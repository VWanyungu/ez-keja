import { timingSafeEqual, createHash } from 'node:crypto';
import express, { type Router } from 'express';
import db from '../../db/knex.js';
import { notFound } from '../../lib/http-error.js';
import type { Env } from '../../lib/http-config.js';
import { handlePaymentCallback, recordEvent } from './service.js';

const digest = (s: string): Buffer => createHash('sha256').update(s).digest();

/** Constant-time comparison; an unset secret never matches. */
export const secretMatches = (given: string, expected: string | undefined): boolean => (expected ?? '').length > 0 && timingSafeEqual(digest(given), digest(expected!));

/** `::ffff:196.201.214.200` to `196.201.214.200` */
const clientIp = (ip: string | undefined): string | null => (ip ? ip.replace(/^::ffff:/, '') : null);

export interface CallbackDeps {
  env?: Env;
  handle?: typeof handlePaymentCallback;
}

/**
 * `POST /payments/mpesa/callback/:secret` (mounted in app.ts OUTSIDE the api-v check: Safaricom cannot send the
 * header). A wrong secret is a 404, an IP outside MPESA_CALLBACK_IP_ALLOWLIST (when set) a 403. Everything else
 * is answered `{ ResultCode: 0 }` so Safaricom does not retry a decided event; a failure while settling is
 * logged and left to the settle-payments job (the charge stays pending).
 */
export function createPaymentsCallbackRouter(deps: CallbackDeps = {}): Router {
  const router = express.Router();
  const handle = deps.handle ?? handlePaymentCallback;

  router.post('/:secret', async (req, res, next) => {
    const env = deps.env ?? process.env;
    if (!secretMatches(String(req.params.secret ?? ''), env.MPESA_CALLBACK_SECRET)) return next(notFound());
    const ip = clientIp(req.ip);
    const allow = (env.MPESA_CALLBACK_IP_ALLOWLIST ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    if (allow.length > 0 && (!ip || !allow.includes(ip))) {
      await recordEvent(db, { chargeId: null, kind: 'callback', outcome: 'rejected', payload: { reason: 'ip_not_allowed' }, ip }).catch(() => undefined);
      return res.status(403).json({ ResultCode: 1, ResultDesc: 'Rejected' });
    }
    try {
      await handle(req.body, { ip });
    } catch (err) {
      console.error('M-Pesa callback could not be settled; the settle-payments job will retry', err);
    }
    return res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
  });

  return router;
}

export default createPaymentsCallbackRouter();
