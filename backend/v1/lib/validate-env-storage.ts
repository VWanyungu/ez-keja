import type { Env } from './http-config.js';

/**
 * Storage, video and production-hardening rules of `findEnvProblems` (names only, never values).
 * Foundation stub: Agent P4 writes the rules here (STORAGE_DRIVER=r2 and the R2 and Cloudflare names in
 * production, https URLs, TRUST_PROXY required, RATE_LIMIT_ENABLED=0 and SEED_DEV_* refused, ...), and
 * stops requiring CLOUDINARY_* in production in validate-env.ts. validate-env.ts already calls this.
 */
export function findStorageEnvProblems(_env: Env = process.env): string[] {
  return [];
}
