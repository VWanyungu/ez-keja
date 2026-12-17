import db from '../../db/knex.js';
import { writeAudit } from '../../lib/audit.js';
import { assetFolder, getCloudinary } from '../../lib/cloudinary.js';
import { photoUrls } from '../../lib/photo-urls.js';
import { generateUuidV7 } from '../../lib/uuid.js';
import type { AuthContext } from '../../middlewares/auth.js';
import type { ValidatedUpload } from '../files/schemas.js';

export interface AdImage {
  fileId: string;
  url: string;
  widthPx: number | null;
  heightPx: number | null;
}

/**
 * Banner image upload (Admin only), mirroring `uploadPhoto`: the type was already checked against the magic bytes, then
 * a signed server-side upload, then a public `files` row. If the row cannot be written the asset is removed again.
 * The file is attached to a campaign afterwards through `imageFileId`.
 */
export async function uploadAdImage(auth: AuthContext, upload: ValidatedUpload): Promise<AdImage> {
  const fileId = generateUuidV7();
  const storage = getCloudinary();
  const stored = await storage.upload({
    publicId: `${assetFolder()}/ads/${fileId}`,
    resourceType: 'image',
    deliveryType: 'upload',
    buffer: upload.buffer,
    mimeType: upload.mimeType,
    filename: upload.filename,
  });
  try {
    await db.transaction(async (trx) => {
      await trx('files').insert({
        id: fileId,
        public_id: stored.publicId,
        resource_type: stored.resourceType,
        delivery_type: stored.deliveryType,
        format: upload.mimeType === 'image/png' ? 'png' : 'jpg',
        original_name: upload.filename,
        mime_type: upload.mimeType,
        size_bytes: upload.buffer.length,
        width_px: stored.width,
        height_px: stored.height,
        visibility: 'public',
        uploaded_by: auth.user.id,
      });
      await writeAudit(trx, { actorUserId: auth.user.id, actorType: 'staff', action: 'ad.image.upload', objectType: 'file', objectId: fileId, changes: { sizeBytes: upload.buffer.length } });
    });
  } catch (err) {
    await storage.destroy(stored).catch((e) => console.error('Could not remove orphaned ad image', e));
    throw err;
  }
  return { fileId, url: photoUrls(stored.publicId).full, widthPx: stored.width, heightPx: stored.height };
}
