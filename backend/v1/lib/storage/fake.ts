import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { HeadResult, ObjectRef, StorageDriver, StorageProvider, StoredObject } from './types.js';

export interface FakeStorageOptions {
  driver?: StorageDriver;
  videoMode?: 'managed' | 'self';
}

/** In-memory StorageProvider for tests: records puts, deletes and cache purges, never touches a network. */
export function createFakeStorage(options: FakeStorageOptions = {}) {
  const driver = options.driver ?? 'r2';
  const objects = new Map<string, { bytes: Buffer; mimeType: string | null; extra?: Partial<HeadResult> }>();
  const puts: Array<{ key: string; kind: string; visibility: string; bytes: number }> = [];
  const deletes: ObjectRef[] = [];
  const purges: string[][] = [];
  const state = { failDelete: false };

  const provider: StorageProvider = {
    driver,
    videoMode: options.videoMode ?? (driver === 'r2' ? 'self' : 'managed'),
    keyPrefix: () => 'khunt/test',
    async put(input): Promise<StoredObject> {
      const bytes = Buffer.isBuffer(input.body) ? input.body : Buffer.from(await Bun.file(input.body.filePath).arrayBuffer());
      objects.set(input.key, { bytes, mimeType: input.mimeType });
      puts.push({ key: input.key, kind: input.kind, visibility: input.visibility, bytes: bytes.length });
      const photo = input.kind === 'photo';
      return {
        driver, key: input.key, kind: input.kind, visibility: input.visibility,
        mimeType: photo ? 'image/webp' : input.mimeType,
        format: photo ? 'webp' : input.mimeType === 'application/pdf' ? 'pdf' : input.mimeType.startsWith('video/') ? 'mp4' : 'jpg',
        bytes: bytes.length, width: photo ? 640 : null, height: photo ? 480 : null,
      };
    },
    async delete(ref) {
      if (state.failDelete) throw new Error('fake storage: delete failed');
      deletes.push(ref);
      objects.delete(ref.key);
      if (ref.visibility === 'public') purges.push([ref.key]);
    },
    imageUrls: (ref) => ({ thumb: `https://fake.test/${ref.key}/thumb.webp`, medium: `https://fake.test/${ref.key}/medium.webp`, full: `https://fake.test/${ref.key}/full.webp` }),
    mediaUrl: (ref) => `https://fake.test/${ref.key}`,
    videoPosterUrls: (ref) => (provider.videoMode === 'managed' ? { thumb: `https://fake.test/${ref.key}/poster-320.jpg`, medium: `https://fake.test/${ref.key}/poster-800.jpg`, full: `https://fake.test/${ref.key}/poster.jpg` } : null),
    signedDownloadUrl: async (ref, ttl) => `https://fake.test/download/${ref.key}?ttl=${ttl}`,
    async presignUpload(input) {
      return { method: 'PUT', url: `https://fake.test/upload/${input.key}`, headers: { 'Content-Type': input.mimeType }, expiresAt: new Date(Date.now() + input.ttlSeconds * 1000), maxBytes: input.maxBytes };
    },
    async head(ref) {
      const o = objects.get(ref.key);
      return o ? { bytes: o.bytes.length, mimeType: o.mimeType, ...o.extra } : null;
    },
    async readRange(ref, from, to) {
      return (objects.get(ref.key)?.bytes ?? Buffer.alloc(0)).subarray(from, to + 1);
    },
    async download(ref, destPath) {
      await mkdir(dirname(destPath), { recursive: true });
      await writeFile(destPath, objects.get(ref.key)?.bytes ?? Buffer.alloc(0));
    },
  };

  return {
    provider,
    puts,
    deletes,
    purges,
    objects,
    state,
    /** What the browser does with the ticket: put bytes under a key. `extra` models a provider that reads the file itself. */
    clientUpload(key: string, bytes: Buffer, mimeType: string | null = 'video/mp4', extra?: Partial<HeadResult>) {
      objects.set(key, { bytes, mimeType, ...(extra && { extra }) });
    },
  };
}

/** The first 32 bytes of an mp4: size, `ftyp`, brand. */
export const MP4_HEADER = Buffer.concat([Buffer.from([0, 0, 0, 0x20]), Buffer.from('ftypisom'), Buffer.alloc(20)]);
export const MOV_HEADER = Buffer.concat([Buffer.from([0, 0, 0, 0x14]), Buffer.from('ftypqt  '), Buffer.alloc(8)]);
