import type { Knex } from 'knex';
import { EVENT_ASSISTED_ADMIN, EVENT_ASSISTED_PAID } from '../../lib/notify.js';
import { registerPurpose, type ChargeRow } from '../payments/port.js';
import { notifyAdmins, notifyUsers, transition, type SearchRow } from './shared.js';

/**
 * Settles an `assisted_search` charge (design 02 section 3, awaiting_payment -> paid). Runs exactly once, inside the
 * payments transaction that marks the charge succeeded, so it does database work only. A payment that arrives when the
 * search is no longer awaiting payment (cancelled meanwhile, or a second charge after a retry) is an orphan: the row
 * keeps `applied_at` null and every Admin is told, who then refunds it by hand.
 */
export async function applyAssistedSearchPayment(trx: Knex.Transaction, charge: ChargeRow): Promise<'applied' | 'orphan'> {
  // Normally the row exists (written with the charge); tolerate a callback that beat it.
  await trx.raw(
    `INSERT INTO assisted_search_charges (charge_id, search_id) VALUES (?, ?) ON CONFLICT (charge_id) DO NOTHING`,
    [charge.id, charge.referenceId],
  );
  const search = (await trx('assisted_searches').where({ id: charge.referenceId }).forUpdate().first()) as SearchRow | undefined;
  const link = (await trx('assisted_search_charges').where({ charge_id: charge.id }).first('applied_at')) as { applied_at: Date | null };
  if (link.applied_at) return 'applied'; // delivered twice: already applied

  if (!search || search.status !== 'awaiting_payment' || search.client_id !== charge.userId) {
    await notifyAdmins(trx, EVENT_ASSISTED_ADMIN, 'orphan_payment', { searchId: charge.referenceId, chargeId: charge.id, amountKes: charge.amountKes }, `orphan:${charge.id}`);
    return 'orphan';
  }
  await transition(trx, search.id, ['awaiting_payment'], 'paid', { paid_at: trx.fn.now() });
  await trx('assisted_search_charges').where({ charge_id: charge.id }).update({ applied_at: trx.fn.now() });
  const area = (await trx('assisted_search_agreements').where({ search_id: search.id }).first('area_name')) as { area_name: string } | undefined;
  await notifyUsers(trx, [search.client_id], EVENT_ASSISTED_PAID, 'paid', { searchId: search.id, areaName: area?.area_name, amountKes: charge.amountKes });
  await notifyAdmins(trx, EVENT_ASSISTED_ADMIN, 'paid_unassigned', { searchId: search.id, areaName: area?.area_name });
  return 'applied';
}

/** Called by payments/register-purposes.ts in every process that can settle a charge (API and cron jobs). */
export function registerAssistedSearchPurpose(): void {
  registerPurpose('assisted_search', {
    onSucceeded: async (trx, charge) => {
      await applyAssistedSearchPayment(trx, charge);
    },
  });
}
