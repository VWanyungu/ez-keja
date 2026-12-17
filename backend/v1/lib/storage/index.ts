import { assetFolder, getCloudinary } from '../cloudinary.js';
import { serviceUnavailable } from '../http-error.js';
import { createCloudinaryProvider } from './cloudinary-adapter.js';
import { createR2Provider } from './r2.js';
import type { ObjectKind, ObjectRef, StorageDriver, StorageProvider } from './types.js';

export * from './types.js';

type Env = Record<string, string | undefined>;

/** The driver new uploads use. Unset means cloudinary, so development is unchanged. */
export function uploadDriver(env: Env = process.env): StorageDriver {
  const raw = (env.STORAGE_DRIVER ?? '').trim().toLowerCase();
  if (raw === '' || raw === 'cloudinary') return 'cloudinary';
  if (raw === 'r2') return 'r2';
  throw serviceUnavailable('File storage is not configured.', { code: 'STORAGE_NOT_CONFIGURED' });
}

const instances: Partial<Record<StorageDriver, StorageProvider>> = {};
let override: StorageProvider | null = null;

/** Test seam: one provider (usually storage/fake.ts) that serves every driver, or null to use the environment. */
export function setStorageProvider(next: StorageProvider | null): void {
  override = next;
}

function r2FromEnv(env: Env): StorageProvider {
  const names = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET_PUBLIC', 'R2_BUCKET_PRIVATE', 'R2_PUBLIC_BASE_URL'] as const;
  if (names.some((name) => !env[name])) {
    throw serviceUnavailable('File storage is not configured.', { code: 'STORAGE_NOT_CONFIGURED' });
  }
  return createR2Provider({
    accountId: env.R2_ACCOUNT_ID!,
    accessKeyId: env.R2_ACCESS_KEY_ID!,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY!,
    bucketPublic: env.R2_BUCKET_PUBLIC!,
    bucketPrivate: env.R2_BUCKET_PRIVATE!,
    publicBaseUrl: env.R2_PUBLIC_BASE_URL!,
    zoneId: env.CLOUDFLARE_ZONE_ID,
    apiToken: env.CLOUDFLARE_API_TOKEN,
    keyPrefix: assetFolder(),
  });
}

/**
 * The provider for `driver` (a files row's `storage_driver`), or for new uploads when omitted. Reads resolve by
 * row, so Cloudinary rows keep working after the switch to R2. Production refuses to run unless new uploads
 * go to R2 (defence in depth behind the boot check in validate-env-storage.ts).
 */
export function getStorage(driver?: StorageDriver): StorageProvider {
  if (override) return override;
  const current = uploadDriver();
  if (process.env.NODE_ENV === 'production' && current !== 'r2') {
    throw serviceUnavailable('File storage is not configured for production.', { code: 'STORAGE_NOT_CONFIGURED' });
  }
  const wanted = driver ?? current;
  return (instances[wanted] ??=
    wanted === 'r2' ? r2FromEnv(process.env) : createCloudinaryProvider(getCloudinary, assetFolder));
}

export interface FileRowRef {
  storage_driver: StorageDriver;
  public_id: string;
  resource_type: string;
  delivery_type: string;
  format: string;
}

/** The ObjectRef of a `files` row. */
export function refOfFile(row: FileRowRef): ObjectRef {
  const visibility = row.delivery_type === 'upload' ? 'public' : 'restricted';
  const kind: ObjectKind =
    row.resource_type === 'video' ? (visibility === 'public' ? 'video' : 'video-source')
    : row.resource_type === 'raw' || visibility === 'restricted' ? 'evidence'
    : 'photo';
  return { driver: row.storage_driver, key: row.public_id, kind, visibility, format: row.format };
}

/** Test seam for the cached R2/Cloudinary instances (they are built from the environment once). */
export function resetStorageCache(): void {
  for (const key of Object.keys(instances) as StorageDriver[]) delete instances[key];
}
