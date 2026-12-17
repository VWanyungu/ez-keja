import { describe, expect, it } from 'bun:test';
import { findEnvProblems } from './validate-env.js';
import { findEnvWarnings, findStorageEnvProblems } from './validate-env-storage.js';

const SECRET = 'a-secret-value';
const base = {
  STAGING_DB_HOST: 'db', STAGING_DB_PORT: '5432', STAGING_DB_USER: 'u', STAGING_DB_PASSWORD: SECRET, STAGING_DB_NAME: 'n',
  PROD_DB_HOST: 'db', PROD_DB_PORT: '5432', PROD_DB_USER: 'u', PROD_DB_PASSWORD: SECRET, PROD_DB_NAME: 'n',
  BETTER_AUTH_SECRET: SECRET, FRONTEND_URL: 'https://app.example.com', BETTER_AUTH_URL: 'https://api.example.com', CORS_ORIGIN: 'https://app.example.com',
};
const r2 = {
  STORAGE_DRIVER: 'r2', R2_ACCOUNT_ID: 'a', R2_ACCESS_KEY_ID: 'k', R2_SECRET_ACCESS_KEY: SECRET, R2_BUCKET_PUBLIC: 'pub', R2_BUCKET_PRIVATE: 'priv',
  R2_PUBLIC_BASE_URL: 'https://media.example.com', CLOUDFLARE_ZONE_ID: 'z', CLOUDFLARE_API_TOKEN: SECRET,
};
const prod = { ...base, ...r2, NODE_ENV: 'production', USESENDY_API_KEY: SECRET, MAIL_FROM: 'a@example.com', TRUST_PROXY: '1' };
const staging = { ...base, NODE_ENV: 'staging', GMAIL_USER: 'a@example.com', GMAIL_APP_PASSWORD: SECRET, CLOUDINARY_CLOUD_NAME: 'c', CLOUDINARY_API_KEY: 'k', CLOUDINARY_API_SECRET: SECRET };

describe('storage and production environment rules', () => {
  it('accepts a complete production and a Cloudinary staging', () => {
    expect(findEnvProblems(prod)).toEqual([]);
    expect(findEnvProblems(staging)).toEqual([]);
  });

  it('production does not need the Cloudinary names any more', () => {
    expect(findEnvProblems(prod).some((p) => p.startsWith('CLOUDINARY'))).toBe(false);
    expect(findEnvProblems({ ...prod, CLOUDINARY_CLOUD_NAME: 'legacy' })).toEqual([]);
  });

  it('production must store on r2, and an unset driver is refused', () => {
    expect(findStorageEnvProblems({ ...prod, STORAGE_DRIVER: 'cloudinary' })).toEqual(['STORAGE_DRIVER (must be r2 in production)']);
    expect(findStorageEnvProblems({ ...prod, STORAGE_DRIVER: undefined })).toContain('STORAGE_DRIVER (must be r2 in production)');
    expect(findStorageEnvProblems({ ...prod, STORAGE_DRIVER: 'gcs' })).toContain('STORAGE_DRIVER (cloudinary or r2)');
  });

  it('lists each missing R2 and Cloudflare name, blank counting as missing', () => {
    const { R2_BUCKET_PRIVATE: _a, CLOUDFLARE_API_TOKEN: _b, ...rest } = prod;
    expect(findStorageEnvProblems({ ...rest, R2_ACCOUNT_ID: '  ' })).toEqual(['R2_ACCOUNT_ID', 'R2_BUCKET_PRIVATE', 'CLOUDFLARE_API_TOKEN']);
  });

  it('needs two distinct buckets and a custom https domain, never r2.dev', () => {
    expect(findStorageEnvProblems({ ...prod, R2_BUCKET_PRIVATE: 'pub' })).toEqual(['R2_BUCKET_PRIVATE (must differ from R2_BUCKET_PUBLIC)']);
    for (const url of ['https://pub-abc.r2.dev', 'http://media.example.com', 'media.example.com', 'https://localhost']) {
      expect(findStorageEnvProblems({ ...prod, R2_PUBLIC_BASE_URL: url })).toHaveLength(1);
    }
  });

  it('staging with r2 needs the R2 names, staging with cloudinary does not', () => {
    expect(findStorageEnvProblems({ ...staging, STORAGE_DRIVER: 'r2' })).toContain('R2_BUCKET_PUBLIC');
    expect(findStorageEnvProblems(staging)).toEqual([]);
    expect(findEnvProblems({ ...staging, ...r2 })).toEqual([]); // r2 staging no longer needs CLOUDINARY_*
  });

  it('production requires TRUST_PROXY and refuses switching the rate limiter off', () => {
    expect(findStorageEnvProblems({ ...prod, TRUST_PROXY: undefined })[0]).toStartWith('TRUST_PROXY');
    expect(findStorageEnvProblems({ ...prod, TRUST_PROXY: '0' })[0]).toStartWith('TRUST_PROXY');
    expect(findStorageEnvProblems({ ...prod, RATE_LIMIT_ENABLED: '0' })[0]).toStartWith('RATE_LIMIT_ENABLED');
    expect(findStorageEnvProblems({ ...prod, RATE_LIMIT_ENABLED: '1' })).toEqual([]);
  });

  it('production refuses development-only names, naming them but not their values', () => {
    const problems = findStorageEnvProblems({ ...prod, SEED_DEV_CATALOGUE: '1', SEED_DEV_SERVICES: '1', INTEGRATION_SEND_MAIL: '1', MAIL_TEST_ADDRESS: 'x@y.z' });
    expect(problems.map((p) => p.split(' ')[0])).toEqual(['INTEGRATION_SEND_MAIL', 'MAIL_TEST_ADDRESS', 'SEED_DEV_CATALOGUE', 'SEED_DEV_SERVICES']);
    expect(JSON.stringify(problems)).not.toContain('x@y.z');
    expect(findStorageEnvProblems({ ...prod, SEED_DEV_CATALOGUE: '' })).toEqual([]);
  });

  it('production URLs must be https and not local', () => {
    expect(findStorageEnvProblems({ ...prod, FRONTEND_URL: 'http://app.example.com' })[0]).toStartWith('FRONTEND_URL');
    expect(findStorageEnvProblems({ ...prod, BETTER_AUTH_URL: 'https://127.0.0.1:3000' })[0]).toStartWith('BETTER_AUTH_URL');
    expect(findStorageEnvProblems({ ...prod, CORS_ORIGIN: 'https://app.example.com,http://localhost:5173' })).toEqual(['CORS_ORIGIN (https and not localhost in production)']);
    expect(findStorageEnvProblems({ ...prod, FRONTEND_URL: 'https://app.local' })[0]).toStartWith('FRONTEND_URL');
  });

  it('staging may still use http URLs and a dev-ish setup', () => {
    expect(findStorageEnvProblems({ ...staging, FRONTEND_URL: 'http://localhost:5173', INTEGRATION_SEND_MAIL: '1' })).toEqual([]);
  });
});

describe('findEnvWarnings', () => {
  it('warns in production when the Maps key or limit is unset, and stays quiet elsewhere', () => {
    expect(findEnvWarnings({ NODE_ENV: 'production' })).toHaveLength(1);
    expect(findEnvWarnings({ NODE_ENV: 'production', GOOGLE_MAPS_API_KEY: 'k' })[0]).toContain('MAPS_DAILY_LIMIT');
    expect(findEnvWarnings({ NODE_ENV: 'production', GOOGLE_MAPS_API_KEY: 'k', MAPS_DAILY_LIMIT: '300' })).toEqual([]);
    expect(findEnvWarnings({ NODE_ENV: 'staging' })).toEqual([]);
  });
});
