import db from '../../db/knex.js';
import { withTx } from '../../db/tx.js';
import { EVENT_ASSISTED_ADMIN, EVENT_ASSISTED_PAID } from '../../lib/notify.js';
import { getPaymentsPort } from '../payments/port.js';
import { lockSearch, notifyAdmins, notifyUsers, transition } from './shared.js';

/** An unpaid search is released after this long with no payment prompt still pending (design 02 section 3). */
export const AWAITING_PAYMENT_TTL_HOURS = 2;
export const UNASSIGNED_ALERT_HOURS = 24;

export interface HousekeepingResult {
  cancelled: number;
  skippedPaymentsUnavailable: number;
  unassignedAlerts: number;
  overdueAlerts: number;
}

/**
 * Hourly job body (jobs/assisted-housekeeping.ts). Idempotent and safe on two instances: each stale search is locked and
 * re-checked, and the Admin alerts carry a dedupe key per search. Needs the payments port to learn whether a prompt is
 * still pending; without it nothing is cancelled (never release a search whose payment might still land).
 */
export async function runHousekeeping(): Promise<HousekeepingResult> {
  const result: HousekeepingResult = { cancelled: 0, skippedPaymentsUnavailable: 0, unassignedAlerts: 0, overdueAlerts: 0 };

  const stale = (await db.raw(
    `SELECT s.id FROM assisted_searches s
      WHERE s.status = 'awaiting_payment'
        AND COALESCE((SELECT max(c.created_at) FROM assisted_search_charges c WHERE c.search_id = s.id), s.updated_at)
            < now() - make_interval(hours => ${AWAITING_PAYMENT_TTL_HOURS})
      ORDER BY s.created_at LIMIT 200`,
  )) as { rows: Array<{ id: string }> };

  for (const { id } of stale.rows) {
    let port;
    try {
      port = getPaymentsPort();
    } catch {
      result.skippedPaymentsUnavailable += 1;
      continue;
    }
    const charges = (await db('assisted_search_charges').where({ search_id: id }).select('charge_id')) as Array<{ charge_id: string }>;
    let pending = false;
    for (const c of charges) pending ||= (await port.getCharge(c.charge_id))?.status === 'pending';
    if (pending) continue;
    const released = await withTx(async (trx) => {
      const search = await lockSearch(trx, id);
      if (search.status !== 'awaiting_payment') return false;
      await transition(trx, id, ['awaiting_payment'], 'cancelled', { cancel_reason: 'payment_expired', closed_at: trx.fn.now() });
      await notifyUsers(trx, [search.client_id], EVENT_ASSISTED_PAID, 'payment_expired', { searchId: id });
      return true;
    });
    if (released) result.cancelled += 1;
  }

  const unassigned = (await db('assisted_searches').where({ status: 'paid' }).whereRaw(`paid_at < now() - make_interval(hours => ${UNASSIGNED_ALERT_HOURS})`).select('id')) as Array<{ id: string }>;
  for (const { id } of unassigned) {
    result.unassignedAlerts += await withTx((trx) => notifyAdmins(trx, EVENT_ASSISTED_ADMIN, 'unassigned_24h', { searchId: id }, `unassigned:${id}`)) > 0 ? 1 : 0;
  }
  const overdue = (await db('assisted_searches').whereIn('status', ['assigned', 'searching', 'viewings_arranged']).where('due_at', '<', db.fn.now()).select('id')) as Array<{ id: string }>;
  for (const { id } of overdue) {
    result.overdueAlerts += await withTx((trx) => notifyAdmins(trx, EVENT_ASSISTED_ADMIN, 'overdue', { searchId: id }, `overdue:${id}`)) > 0 ? 1 : 0;
  }
  return result;
}
