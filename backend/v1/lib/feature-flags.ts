import type { RequestHandler } from 'express';
import type { Env } from './http-config.js';
import { HttpError } from './http-error.js';

const truthy = (raw: string | undefined): boolean => ['1', 'true'].includes((raw ?? '').trim().toLowerCase());

/**
 * Release 2 switches, read from the environment on every call (restart to flip: the API is one PM2
 * instance). Both default OFF. This file must stay free of database imports: validate-env.ts reads it
 * before anything connects.
 */

/** The House Hunter Pass switch (1 or true turns it on). `lib/entitlement.ts` re-exports it. */
export const isPassRequired = (env: Env = process.env): boolean => truthy(env.PASS_REQUIRED);

/** BRD precondition: legal advice on the Estate Agents Act (Cap. 533) before assisted search goes live. */
export const isAssistedSearchEnabled = (env: Env = process.env): boolean => truthy(env.ASSISTED_SEARCH_ENABLED);

/** Mount in front of every assisted-search route: 404 `FEATURE_DISABLED` while the switch is off. */
export const requireAssistedSearchEnabled =
  (env: Env = process.env): RequestHandler =>
  (_req, _res, next) =>
    isAssistedSearchEnabled(env)
      ? next()
      : next(new HttpError(404, 'Not found', { code: 'FEATURE_DISABLED' }));
