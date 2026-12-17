import type { Knex } from 'knex';
import { writeAudit } from '../../lib/audit.js';
import { EVENT_PASS_RECEIPT, createNotifications } from '../../lib/notify.js';
import { registerPurpose, type ChargeRow } from '../payments/port.js';

/**
 * The `pass` charge purpose (design 01 D5, D6). `onSucceeded` runs inside the transaction that settles the
 * charge, exactly once: a purchase while a pass is active EXTENDS it (the new window starts at the end of the
 * user's chain of non-revoked passes). A full refund revokes that pass; a partial one leaves it.
 */
export async function passDurationDays(conn: Knex | Knex.Transaction): Promise<number> {
  const row = (await conn('settings').where({ key: 'pass_duration_days' }).first('value')) as { value: string | number } | undefined;
  return Number(row?.value ?? 14);
}

/** Serialises every pass change of one user (purchase settle, admin grant) so two cannot both start at the same instant. */
export const lockPassChain = (trx: Knex.Transaction, userId: string) => trx.raw("SELECT pg_advisory_xact_lock(hashtext('pass:' || ?))", [userId]);

export async function onPassPurchased(trx: Knex.Transaction, charge: ChargeRow): Promise<void> {
  await lockPassChain(trx, charge.userId);
  const days = await passDurationDays(trx);
  const { rows } = (await trx.raw(
    `WITH chain AS (SELECT max(expires_at) AS ends FROM passes WHERE user_id = ? AND revoked_at IS NULL),
          w AS (SELECT greatest(now(), coalesce((SELECT ends FROM chain), now())) AS starts_at,
                       coalesce((SELECT ends FROM chain), now()) > now() AS extended)
     INSERT INTO passes (user_id, charge_id, source, starts_at, expires_at)
     SELECT ?::uuid, ?::uuid, 'payment', w.starts_at, w.starts_at + make_interval(days => ?::int) FROM w
     RETURNING id, starts_at, expires_at, (SELECT extended FROM w) AS extended`,
    [charge.userId, charge.userId, charge.id, days],
  )) as { rows: Array<{ id: string; starts_at: Date; expires_at: Date; extended: boolean }> };
  const pass = rows[0]!;
  await writeAudit(trx, { actorUserId: null, actorType: 'system', action: 'pass.purchased', objectType: 'pass', objectId: pass.id, changes: { chargeId: charge.id, userId: charge.userId, startsAt: pass.starts_at, expiresAt: pass.expires_at } });
  await createNotifications(trx, [
    {
      userId: charge.userId,
      eventCode: EVENT_PASS_RECEIPT,
      payload: {
        passId: pass.id,
        chargeId: charge.id,
        amountKes: charge.amountKes,
        receipt: charge.mpesaReceipt,
        startsAt: new Date(pass.starts_at).toISOString(),
        expiresAt: new Date(pass.expires_at).toISOString(),
        extended: pass.extended,
      },
    },
  ]);
}

export async function onPassRefunded(
  trx: Knex.Transaction,
  charge: ChargeRow,
  refund: { id: string; amountKes: number; full: boolean },
): Promise<void> {
  if (!refund.full) return;
  const n = await trx('passes').where({ charge_id: charge.id }).whereNull('revoked_at').update({ revoked_at: trx.fn.now(), revoked_reason: 'refunded' });
  if (n > 0) await writeAudit(trx, { actorUserId: null, actorType: 'system', action: 'pass.revoked', objectType: 'pass', objectId: charge.id, changes: { reason: 'refunded', refundId: refund.id, userId: charge.userId } });
}

export function registerPassPurpose(): void {
  registerPurpose('pass', { onSucceeded: onPassPurchased, onRefunded: onPassRefunded });
}
