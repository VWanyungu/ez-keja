import { describe, expect, it } from 'bun:test';
import sharp from 'sharp';
import { makePhotoVariants } from './images.js';

// A real JPEG with GPS EXIF, built with sharp itself (no fixture file).
async function jpegWithGps(width: number, height: number): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: '#a52' } })
    .withExif({ IFD3: { GPSLatitudeRef: 'S', GPSLatitude: '1/1 17/1 0/1', GPSLongitudeRef: 'E', GPSLongitude: '36/1 49/1 0/1' } })
    .jpeg()
    .toBuffer();
}

describe('makePhotoVariants', () => {
  it('makes three WebP files, caps the long edge and never enlarges', async () => {
    const out = await makePhotoVariants(await jpegWithGps(2400, 1200));
    expect(out.map((v) => v.name)).toEqual(['thumb', 'medium', 'full']);
    expect(out.map((v) => v.width)).toEqual([320, 800, 1600]);
    expect(out.map((v) => v.height)).toEqual([160, 400, 800]);
    for (const v of out) expect((await sharp(v.data).metadata()).format).toBe('webp');

    const small = await makePhotoVariants(await jpegWithGps(200, 100));
    expect(small.map((v) => v.width)).toEqual([200, 200, 200]);
  });

  it('drops all metadata, GPS included', async () => {
    const source = await jpegWithGps(400, 300);
    expect((await sharp(source).metadata()).exif).toBeDefined();
    for (const v of await makePhotoVariants(source)) {
      const meta = await sharp(v.data).metadata();
      expect(meta.exif).toBeUndefined();
    }
  });

  it('applies the EXIF orientation before the metadata goes', async () => {
    const rotated = await sharp({ create: { width: 400, height: 200, channels: 3, background: '#000' } }).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    const full = (await makePhotoVariants(rotated)).find((v) => v.name === 'full')!;
    expect([full.width, full.height]).toEqual([200, 400]);
  });

  it('rejects a pixel bomb and garbage with 415', async () => {
    const bomb = await sharp({ create: { width: 9000, height: 9000, channels: 3, background: '#000' } }).png({ compressionLevel: 9 }).toBuffer();
    await expect(makePhotoVariants(bomb)).rejects.toMatchObject({ status: 415, code: 'INVALID_IMAGE' });
    await expect(makePhotoVariants(Buffer.from('not an image'))).rejects.toMatchObject({ status: 415 });
  });
});
