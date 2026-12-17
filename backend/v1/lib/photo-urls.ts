import { getCloudinary } from './cloudinary.js';

/**
 * Photo delivery URLs. Split out of public-catalogue.ts by the release 2 foundation so the storage work
 * (Agent P4: per-row storage driver, R2 variants) owns this file alone; public-catalogue.ts re-exports it.
 */
export interface PhotoUrls {
  thumb: string;
  medium: string;
  full: string;
}

/** NFR-PRF-02: three delivery sizes (thumb 320, medium 800, full) from the public Cloudinary id. */
export function photoUrls(publicId: string): PhotoUrls {
  const storage = getCloudinary();
  return {
    thumb: storage.publicUrl(publicId, 320),
    medium: storage.publicUrl(publicId, 800),
    full: storage.publicUrl(publicId),
  };
}
