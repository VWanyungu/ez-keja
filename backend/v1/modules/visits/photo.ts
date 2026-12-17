import type { AuthContext } from '../../middlewares/auth.js';
import type { ValidatedUpload } from '../files/schemas.js';
import { uploadEvidence } from '../files/service.js';

/**
 * The visit photo is stored as a restricted file through the exported `uploadEvidence` (the storage package keeps its
 * signature). The file row's server-side `created_at` is the time stamp the visit later checks; the client's clock, EXIF data and
 * location are never read or kept (no geotagging, owner decision 2026-12-17).
 */
export async function uploadVisitPhoto(auth: AuthContext, upload: ValidatedUpload, upload_ = uploadEvidence): Promise<{ fileId: string; uploadedAt: Date }> {
  const file = await upload_(auth, upload);
  return { fileId: file.id, uploadedAt: file.createdAt };
}
