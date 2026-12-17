import { AwsClient } from 'aws4fetch';
import { HttpError } from '../http-error.js';
import { makePhotoVariants } from './images.js';
import type { ObjectRef, StorageProvider, Visibility } from './types.js';

export interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketPublic: string;
  bucketPrivate: string;
  /** https://media.<domain>, bound to the public bucket (never an r2.dev address). */
  publicBaseUrl: string;
  /** Cloudflare cache purge; without them an erase cannot reach the CDN and `delete` fails for public objects. */
  zoneId?: string | undefined;
  apiToken?: string | undefined;
  keyPrefix: string;
}

const TIMEOUT_MS = 60_000;
const IMMUTABLE = 'public, max-age=31536000, immutable';
const PHOTO_VARIANT_FILES = ['thumb.webp', 'medium.webp', 'full.webp'] as const;

function storageError(message: string, cause?: unknown): HttpError {
  return new HttpError(502, message, { expose: true, code: 'STORAGE_ERROR', cause });
}

/**
 * Cloudflare R2 over the S3 API, signed with aws4fetch. Keys are never reused (UUIDv7 based), so every public
 * object is immutable and cached for a year; that is why an erasure must purge the CDN. `fetchFn` is injected so
 * tests stub the network.
 */
export function createR2Provider(config: R2Config, fetchFn: typeof fetch = fetch): StorageProvider {
  const aws = new AwsClient({
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    service: 's3',
    region: 'auto',
    retries: 0,
  });
  const endpoint = `https://${config.accountId}.r2.cloudflarestorage.com`;
  const base = config.publicBaseUrl.replace(/\/+$/, '');
  const bucketOf = (visibility: Visibility) => (visibility === 'public' ? config.bucketPublic : config.bucketPrivate);
  const objectUrl = (visibility: Visibility, key: string) => `${endpoint}/${bucketOf(visibility)}/${key}`;
  const publicUrl = (key: string) => `${base}/${key}`;
  /** The stored objects behind one ref: three WebP files for a photo, one object otherwise. */
  const keysOf = (ref: ObjectRef) => (ref.kind === 'photo' ? PHOTO_VARIANT_FILES.map((f) => `${ref.key}/${f}`) : [ref.key]);

  async function send(url: string, init: RequestInit & { aws?: { signQuery?: boolean } }): Promise<Response> {
    const signed = await aws.sign(url, init);
    try {
      return await fetchFn(signed, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (err) {
      throw storageError('File storage is unreachable.', err);
    }
  }

  async function putObject(visibility: Visibility, key: string, body: BodyInit, contentType: string, extra: Record<string, string> = {}) {
    const res = await send(objectUrl(visibility, key), {
      method: 'PUT',
      body,
      headers: {
        'content-type': contentType,
        'cache-control': visibility === 'public' ? IMMUTABLE : 'private, no-store',
        ...extra,
      },
    });
    if (!res.ok) throw storageError('File storage rejected the upload.', `PUT ${res.status}`);
  }

  async function deleteObject(visibility: Visibility, key: string) {
    const res = await send(objectUrl(visibility, key), { method: 'DELETE' });
    // 204 for a missing key, but treat 404 as success too: delete must be idempotent.
    if (!res.ok && res.status !== 404) throw storageError('File storage could not delete the file.', `DELETE ${res.status}`);
  }

  async function purgeCache(urls: string[]) {
    if (!config.zoneId || !config.apiToken) {
      throw storageError('The CDN cache cannot be purged: Cloudflare is not configured.');
    }
    let res: Response;
    try {
      res = await fetchFn(`https://api.cloudflare.com/client/v4/zones/${config.zoneId}/purge_cache`, {
        method: 'POST',
        headers: { authorization: `Bearer ${config.apiToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({ files: urls }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      throw storageError('The CDN cache could not be purged.', err);
    }
    const body = (await res.json().catch(() => ({}))) as { success?: boolean };
    if (!res.ok || body.success === false) throw storageError('The CDN cache could not be purged.', `purge ${res.status}`);
  }

  return {
    driver: 'r2',
    videoMode: 'self',
    keyPrefix: () => config.keyPrefix,

    async put(input) {
      const { key, kind, visibility } = input;
      const isPhoto = kind === 'photo';
      if ((kind === 'photo' || kind === 'video') !== (visibility === 'public')) {
        throw new Error(`storage: ${kind} objects are ${kind === 'photo' || kind === 'video' ? 'public' : 'restricted'}`);
      }
      if (isPhoto) {
        if (!Buffer.isBuffer(input.body)) throw new Error('storage: a photo is uploaded as a buffer');
        const variants = await makePhotoVariants(input.body);
        const done: string[] = [];
        try {
          for (const v of variants) {
            await putObject('public', `${key}/${v.name}.webp`, new Uint8Array(v.data), 'image/webp');
            done.push(`${key}/${v.name}.webp`);
          }
        } catch (err) {
          await Promise.all(done.map((k) => deleteObject('public', k).catch(() => undefined)));
          throw err;
        }
        const full = variants.find((v) => v.name === 'full')!;
        return { driver: 'r2', key, kind, visibility, mimeType: 'image/webp', format: 'webp', bytes: full.data.length, width: full.width, height: full.height };
      }

      const file = Buffer.isBuffer(input.body) ? null : Bun.file(input.body.filePath);
      const bytes = Buffer.isBuffer(input.body) ? input.body.length : file!.size;
      // A file on disk is streamed, so its hash is not computed: the signature covers headers only.
      await putObject(
        visibility,
        key,
        Buffer.isBuffer(input.body) ? new Uint8Array(input.body) : file!,
        input.mimeType,
        file ? { 'x-amz-content-sha256': 'UNSIGNED-PAYLOAD' } : {},
      );
      const format = input.mimeType === 'application/pdf' ? 'pdf' : input.mimeType === 'image/png' ? 'png' : input.mimeType === 'image/jpeg' ? 'jpg' : input.mimeType === 'video/quicktime' ? 'mov' : 'mp4';
      return { driver: 'r2', key, kind, visibility, mimeType: input.mimeType, format, bytes, width: null, height: null };
    },

    async delete(ref) {
      for (const key of keysOf(ref)) await deleteObject(ref.visibility, key);
      // Without this an erased public file stays served from the edge for up to a year.
      if (ref.visibility === 'public') await purgeCache(keysOf(ref).map(publicUrl));
    },

    imageUrls: (ref) => ({ thumb: publicUrl(`${ref.key}/thumb.webp`), medium: publicUrl(`${ref.key}/medium.webp`), full: publicUrl(`${ref.key}/full.webp`) }),
    mediaUrl: (ref) => publicUrl(ref.key),
    videoPosterUrls: () => null,

    async signedDownloadUrl(ref, ttlSeconds) {
      if (ref.visibility === 'public') return publicUrl(ref.key);
      const url = new URL(objectUrl(ref.visibility, ref.key));
      url.searchParams.set('X-Amz-Expires', String(ttlSeconds));
      return (await aws.sign(url.toString(), { method: 'GET', aws: { signQuery: true } })).url;
    },

    async presignUpload(input) {
      const url = new URL(objectUrl(input.visibility, input.key));
      url.searchParams.set('X-Amz-Expires', String(input.ttlSeconds));
      const signed = await aws.sign(url.toString(), { method: 'PUT', aws: { signQuery: true } });
      // shortcut: S3 presigned PUT cannot cap the size (Content-Length is not signed). `complete` rejects an
      // oversize object, the ticket lives minutes, and a bucket lifecycle rule expires uploads/ after a day.
      return {
        method: 'PUT',
        url: signed.url,
        headers: { 'Content-Type': input.mimeType },
        expiresAt: new Date(Date.now() + input.ttlSeconds * 1000),
        maxBytes: input.maxBytes,
      };
    },

    async head(ref) {
      const res = await send(objectUrl(ref.visibility, ref.key), { method: 'HEAD' });
      if (res.status === 404) return null;
      if (!res.ok) throw storageError('File storage could not read the file.', `HEAD ${res.status}`);
      return { bytes: Number(res.headers.get('content-length') ?? 0), mimeType: res.headers.get('content-type') };
    },

    async readRange(ref, from, to) {
      const res = await send(objectUrl(ref.visibility, ref.key), { method: 'GET', headers: { range: `bytes=${from}-${to}` } });
      if (!res.ok) throw storageError('File storage could not read the file.', `GET ${res.status}`);
      return Buffer.from(await res.arrayBuffer()).subarray(0, to - from + 1);
    },

    async download(ref, destPath) {
      const res = await send(objectUrl(ref.visibility, ref.key), { method: 'GET' });
      if (!res.ok) throw storageError('File storage could not read the file.', `GET ${res.status}`);
      await Bun.write(destPath, res);
    },
  };
}
