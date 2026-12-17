import type { Knex } from 'knex';
import { badRequest, conflict } from '../../lib/http-error.js';
import { getPaymentsPort } from '../payments/port.js';
import { agreementOf, appliedChargeId, type SearchRow } from './shared.js';

/**
 * One refund per search, recorded through the payments port inside the caller's transaction (money is paid out by hand,
 * design 01 D4). Returns the columns to write on the search row in the same UPDATE that changes its status.
 */
export async function recordSearchRefund(
  trx: Knex.Transaction,
  search: SearchRow,
  amountKes: number,
  reason: string,
  actorUserId: string,
): Promise<{ refund_id: string; refund_kes: number; refunded_at: Knex.Raw }> {
  if (search.refund_id) throw conflict('A refund was already recorded for this search.', { code: 'REFUND_ALREADY_RECORDED' });
  const chargeId = await appliedChargeId(trx, search.id);
  const agreement = await agreementOf(trx, search.id);
  if (!chargeId || !agreement) throw conflict('This search has no settled payment to refund.', { code: 'REFUND_NOT_ALLOWED' });
  if (amountKes > agreement.price_kes) {
    throw badRequest(`A refund cannot exceed the KES ${agreement.price_kes} paid.`, { code: 'REFUND_EXCEEDS_CHARGE' });
  }
  const refundId = await getPaymentsPort().refund({ chargeId, amountKes, reason }, { actorUserId, trx });
  return { refund_id: refundId, refund_kes: amountKes, refunded_at: trx.fn.now() };
}
