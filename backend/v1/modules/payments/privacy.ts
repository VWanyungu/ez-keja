import type { PrivacyHook } from '../../lib/privacy-hooks.js';
import { conflict } from '../../lib/http-error.js';

/**
 * Erasure and export for payments and passes (design 01 section 2, through lib/privacy-hooks.ts).
 *  - refuse while a charge is pending (money may be moving; 409 `PAYMENT_PENDING`);
 *  - revoke passes that are still running, reason `account_erased`;
 *  - mask the charge phone to the literal `erased` (ck_pc_msisdn allows it). The ledger rows themselves stay
 *    as financial records: retained 7 years (owner decision), then removable by a manual job. `payment_events`
 *    are append-only, so their phones were masked when written and are never touched here.
 */
export const paymentsPrivacyHook: PrivacyHook = {
  name: 'payments',

  async precheckErasure(conn, userId) {
    const pending = await conn('payment_charges').where({ user_id: userId, status: 'pending' }).first('id');
    if (pending) throw conflict('A payment is still waiting for M-Pesa. Try again in a few minutes.', { code: 'PAYMENT_PENDING' });
  },

  async erase(trx, { userId }) {
    await trx('passes').where({ user_id: userId }).whereNull('revoked_at').whereRaw('expires_at > now()').update({ revoked_at: trx.fn.now(), revoked_reason: 'account_erased' });
    await trx('payment_charges').where({ user_id: userId }).whereNot({ msisdn: 'erased' }).update({ msisdn: 'erased' });
  },

  async exportSection(trx, userId) {
    const [charges, refunds, passes] = await Promise.all([
      trx('payment_charges').where({ user_id: userId }).orderBy('created_at').select('id', 'purpose', 'amount_kes', 'msisdn', 'status', 'mpesa_receipt', 'failure_code', 'paid_at', 'created_at'),
      trx('payment_refunds as r').join('payment_charges as c', 'c.id', 'r.charge_id').where('c.user_id', userId).orderBy('r.created_at').select('r.id', 'r.charge_id', 'r.amount_kes', 'r.status', 'r.created_at'),
      trx('passes').where({ user_id: userId }).orderBy('created_at').select('id', 'source', 'starts_at', 'expires_at', 'revoked_at', 'revoked_reason', 'created_at'),
    ]);
    return { charges, refunds, passes };
  },
};
