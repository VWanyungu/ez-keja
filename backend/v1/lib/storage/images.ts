import sharp from 'sharp';
import { HttpError } from '../http-error.js';

export interface Variant {
  name: 'thumb' | 'medium' | 'full';
  data: Buffer;
  width: number;
  height: number;
}

// Long edge and WebP quality per variant (design 04 section 1.3). Never enlarged.
const VARIANTS = [
  { name: 'thumb', edge: 320, quality: 70 },
  { name: 'medium', edge: 800, quality: 76 },
  { name: 'full', edge: 1600, quality: 80 },
] as const;

/** A decoded 40-megapixel image is about 160 MB of RAM; anything bigger is refused before decoding. */
export const MAX_INPUT_PIXELS = 40e6;

// At most two images in flight: one process serves the whole API (max_memory_restart).
let running = 0;
const waiting: Array<() => void> = [];
async function slot<T>(fn: () => Promise<T>): Promise<T> {
  while (running >= 2) await new Promise<void>((resolve) => waiting.push(resolve));
  running += 1;
  try {
    return await fn();
  } finally {
    running -= 1;
    waiting.shift()?.();
  }
}

/**
 * Three WebP variants. `rotate()` applies the EXIF orientation and sharp drops every other piece of metadata,
 * GPS included, because output metadata is only kept on request.
 */
export function makePhotoVariants(input: Buffer): Promise<Variant[]> {
  return slot(async () => {
    try {
      const base = sharp(input, { limitInputPixels: MAX_INPUT_PIXELS }).rotate();
      return await Promise.all(
        VARIANTS.map(async ({ name, edge, quality }) => {
          const { data, info } = await base
            .clone()
            .resize({ width: edge, height: edge, fit: 'inside', withoutEnlargement: true })
            .webp({ quality })
            .toBuffer({ resolveWithObject: true });
          return { name, data, width: info.width, height: info.height };
        }),
      );
    } catch (err) {
      throw new HttpError(415, 'The image could not be processed. Try another file.', { code: 'INVALID_IMAGE', cause: err });
    }
  });
}
