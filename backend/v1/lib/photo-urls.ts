import { getStorage, uploadDriver, type StorageDriver } from './storage/index.js';

/**
 * Photo delivery URLs. Split out of public-catalogue.ts by the release 2 foundation so the storage work
 * (Agent P4: per-row storage driver, R2 variants) owns this file alone; public-catalogue.ts re-exports it.
 */
export interface PhotoUrls {
  thumb: string;
  medium: string;
  full: string;
}

/**
 * NFR-PRF-02: three delivery sizes (thumb 320, medium 800, full) of a stored photo.
 * `driver` is the files row's `storage_driver`. Until the call sites pass it (release 2 phase B) the current
 * upload driver is assumed, which is right while an environment holds files of one driver only (dev and staging:
 * Cloudinary; production starts empty on R2).
 */
export function photoUrls(publicId: string, driver: StorageDriver = uploadDriver()): PhotoUrls {
  return getStorage(driver).imageUrls({ driver, key: publicId, kind: 'photo', visibility: 'public' });
}
