import { parseCorsOrigins, parseTrustProxy, type Env } from './http-config.js';

const filled = (env: Env, name: string): boolean => (env[name] ?? '').trim() !== '';

const R2_NAMES = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET_PUBLIC', 'R2_BUCKET_PRIVATE', 'R2_PUBLIC_BASE_URL', 'CLOUDFLARE_ZONE_ID', 'CLOUDFLARE_API_TOKEN'];
// Names that only exist for development and tests: a production process must not carry them.
const DEV_ONLY = /^(SEED_DEV_[A-Z_]+|INTEGRATION_SEND_MAIL|MAIL_TEST_ADDRESS)$/;

function urlProblem(value: string): 'not a URL' | 'not https' | 'local host' | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return 'not a URL';
  }
  if (url.protocol !== 'https:') return 'not https';
  const host = url.hostname;
  return host === 'localhost' || host.startsWith('127.') || host === '[::1]' || host.endsWith('.local') || host.endsWith('.localhost') ? 'local host' : null;
}

/**
 * Storage, video and production-hardening rules of `findEnvProblems` (names only, never values). Called for
 * staging and production only (development stays permissive; an unset STORAGE_DRIVER there means Cloudinary).
 *
 *  - STORAGE_DRIVER is cloudinary (default) or r2; production must use r2 and then needs the R2 and Cloudflare names.
 *  - Production refuses what only development uses and what weakens the edge: RATE_LIMIT_ENABLED off, SEED_DEV_*,
 *    INTEGRATION_SEND_MAIL, MAIL_TEST_ADDRESS; it needs TRUST_PROXY and https, non-local URLs.
 *  - The Cloudinary names are required by validate-env.ts for staging when the driver is not r2.
 */
export function findStorageEnvProblems(env: Env = process.env): string[] {
  const production = env.NODE_ENV === 'production';
  const problems: string[] = [];
  const driver = (env.STORAGE_DRIVER ?? '').trim().toLowerCase();

  if (driver !== '' && driver !== 'cloudinary' && driver !== 'r2') problems.push('STORAGE_DRIVER (cloudinary or r2)');
  if (production && driver !== 'r2') problems.push('STORAGE_DRIVER (must be r2 in production)');

  if (production || driver === 'r2') {
    for (const name of R2_NAMES) if (!filled(env, name)) problems.push(name);
    const pub = env.R2_BUCKET_PUBLIC?.trim();
    if (pub && pub === env.R2_BUCKET_PRIVATE?.trim()) problems.push('R2_BUCKET_PRIVATE (must differ from R2_BUCKET_PUBLIC)');
    const base = env.R2_PUBLIC_BASE_URL?.trim();
    if (base) {
      let host = '';
      try {
        host = new URL(base).hostname;
      } catch {
        // reported below
      }
      if (urlProblem(base) !== null || host.endsWith('.r2.dev')) {
        problems.push('R2_PUBLIC_BASE_URL (an https custom domain such as media.<domain>, never r2.dev)');
      }
    }
  }

  if (production) {
    let hops: boolean | number | string = false;
    try {
      hops = parseTrustProxy(env.TRUST_PROXY);
    } catch {
      // the generic rule in validate-env.ts already reports a bad value
    }
    if (hops === false) problems.push('TRUST_PROXY (required in production behind nginx, e.g. 1)');

    const flag = (env.RATE_LIMIT_ENABLED ?? '').trim().toLowerCase();
    if (flag === '0' || flag === 'false') problems.push('RATE_LIMIT_ENABLED (must not be switched off in production)');

    for (const name of Object.keys(env).sort()) {
      if (DEV_ONLY.test(name) && filled(env, name)) problems.push(`${name} (development only, remove it from production)`);
    }

    const urls: Array<[string, string]> = [
      ['FRONTEND_URL', env.FRONTEND_URL ?? ''],
      ['BETTER_AUTH_URL', env.BETTER_AUTH_URL ?? ''],
      ...parseCorsOrigins(env.CORS_ORIGIN).map((origin): [string, string] => ['CORS_ORIGIN', origin]),
    ];
    for (const [name, value] of urls) {
      if (value !== '' && !value.includes('*') && urlProblem(value) !== null) problems.push(`${name} (https and not localhost in production)`);
    }
  }
  return problems;
}

/** Logged by scripts/preflight.ts, never fatal: the app works without them, but production should not run blind. */
export function findEnvWarnings(env: Env = process.env): string[] {
  if (env.NODE_ENV !== 'production') return [];
  const warnings: string[] = [];
  if (!filled(env, 'GOOGLE_MAPS_API_KEY')) warnings.push('GOOGLE_MAPS_API_KEY is not set: commute estimates will answer "unavailable".');
  else if (!filled(env, 'MAPS_DAILY_LIMIT')) {
    warnings.push('MAPS_DAILY_LIMIT is not set (default 1000 a day, above the free tier): set it, and a Google Cloud budget alert, because the counter resets on restart.');
  }
  return warnings;
}
