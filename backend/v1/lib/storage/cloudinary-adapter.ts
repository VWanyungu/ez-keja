import type { AssetRef, CloudinaryClient, ResourceType } from '../cloudinary.js';
import { HttpError } from '../http-error.js';
import type { ObjectRef, StorageProvider } from './types.js';

const FORMAT_BY_MIME: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'application/pdf': 'pdf' };
const MIME_BY_VIDEO_FORMAT: Record<string, string> = { mp4: 'video/mp4', mov: 'video/quicktime' };

function unsupported(what: string): HttpError {
  return new HttpError(501, `${what} is not available with the Cloudinary driver.`, { code: 'STORAGE_UNSUPPORTED' });
}

function assetOf(ref: ObjectRef): AssetRef {
  const resourceType: ResourceType =
    ref.kind === 'video' || ref.kind === 'video-source'
      ? 'video'
      : ref.kind === 'evidence' && (ref.format === 'pdf' || ref.key.endsWith('.pdf'))
        ? 'raw'
        : 'image';
  return { publicId: ref.key, resourceType, deliveryType: ref.visibility === 'public' ? 'upload' : 'authenticated' };
}

/**
 * The existing Cloudinary client as a StorageProvider (dev and staging). `getClient` is called on every use so
 * `setCloudinaryClient` (the test seam) keeps working. Photos and evidence go through the API as before; video
 * is uploaded by the browser straight to Cloudinary and transcoded on delivery (videoMode managed).
 */
export function createCloudinaryProvider(getClient: () => CloudinaryClient, prefix: () => string): StorageProvider {
  return {
    driver: 'cloudinary',
    videoMode: 'managed',
    keyPrefix: prefix,

    async put(input) {
      if (!Buffer.isBuffer(input.body) || input.kind === 'video' || input.kind === 'video-source') {
        throw unsupported('Server-side video upload');
      }
      const asset = assetOf({ driver: 'cloudinary', ...input, format: FORMAT_BY_MIME[input.mimeType] });
      const stored = await getClient().upload({ ...asset, buffer: input.body, mimeType: input.mimeType, filename: input.filename });
      return {
        driver: 'cloudinary',
        key: stored.publicId,
        kind: input.kind,
        visibility: input.visibility,
        mimeType: input.mimeType,
        format: FORMAT_BY_MIME[input.mimeType] ?? stored.format,
        bytes: input.body.length,
        width: stored.width,
        height: stored.height,
      };
    },

    delete: (ref) => getClient().destroy(assetOf(ref)),

    imageUrls(ref) {
      const client = getClient();
      return { thumb: client.publicUrl(ref.key, 320), medium: client.publicUrl(ref.key, 800), full: client.publicUrl(ref.key) };
    },

    mediaUrl: (ref) => getClient().videoUrl(ref.key),

    videoPosterUrls(ref) {
      const client = getClient();
      return { thumb: client.videoPosterUrl(ref.key, 320), medium: client.videoPosterUrl(ref.key, 800), full: client.videoPosterUrl(ref.key) };
    },

    async signedDownloadUrl(ref, ttl) {
      return getClient().privateDownloadUrl({ ...assetOf(ref), format: ref.format ?? '' }, ttl);
    },

    async presignUpload(input) {
      const { url, fields } = getClient().signUpload(assetOf({ driver: 'cloudinary', ...input }));
      // Cloudinary accepts a signature for an hour; maxBytes is advisory here and re-checked by `complete`.
      return { method: 'POST', url, fields, expiresAt: new Date(Date.now() + Math.min(input.ttlSeconds, 3600) * 1000), maxBytes: input.maxBytes };
    },

    async head(ref) {
      const info = await getClient().resourceInfo(assetOf(ref));
      if (!info) return null;
      return {
        bytes: info.bytes,
        mimeType: MIME_BY_VIDEO_FORMAT[info.format] ?? null,
        format: info.format,
        ...(info.duration !== null && { durationSeconds: info.duration }),
        ...(info.width !== null && { width: info.width }),
        ...(info.height !== null && { height: info.height }),
      };
    },

    async readRange() {
      throw unsupported('Reading file bytes');
    },
    async download() {
      throw unsupported('Downloading a source file');
    },
  };
}
