import type { VideoMime } from './limits.js';

// Brands of the ISO base media family that phones and cameras write: ISO/MP4 (isom, iso2..., mp41, mp42, avc1,
// M4V), QuickTime (`qt  `), 3GPP and DASH.
const BRAND = /^(iso[2-9m]|mp4[12]|avc1|M4V[ HP]?|qt {2}|3gp.|3g2.|dash)$/;

/**
 * The magic-byte check of an uploaded video: the first 32 bytes must open with an `ftyp` box holding a known
 * brand. Returns the container the bytes say it is, or null. The client's Content-Type is never trusted.
 */
export function sniffVideo(head: Buffer): VideoMime | null {
  if (head.length < 12 || head.subarray(4, 8).toString('latin1') !== 'ftyp') return null;
  const brand = head.subarray(8, 12).toString('latin1');
  if (!BRAND.test(brand)) return null;
  return brand === 'qt  ' ? 'video/quicktime' : 'video/mp4';
}
