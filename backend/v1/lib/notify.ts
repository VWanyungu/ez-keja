import type { Knex } from 'knex';

/** Owner decision: notifications are email only (plus the in-app list). Phase 9 sends the email. */
const DELIVERY_CHANNELS = ['email'] as const;

export interface NotificationInput {
  userId: string;
  /** SRS §10.2 event code, `N-01` to `N-99` (the allocation per area is in release2/00-reconciliation.md). */
  eventCode: string;
  payload: Record<string, unknown>;
}

/**
 * Writes `notifications` rows and one pending `notification_deliveries` row per channel, exactly as
 * the reminder job does (`modules/availability/reminders.ts`). Rows only: the email sender and the
 * in-app list are Phase 9. Call inside the caller's transaction so they commit with the change.
 */
export async function createNotifications(
  trx: Knex.Transaction,
  items: readonly NotificationInput[],
): Promise<number> {
  if (items.length === 0) return 0;
  const rows = (await trx('notifications')
    .insert(
      items.map((item) => ({
        user_id: item.userId,
        event_code: item.eventCode,
        payload: JSON.stringify(item.payload),
      })),
    )
    .returning('id')) as Array<{ id: string }>;
  await trx('notification_deliveries').insert(
    rows.flatMap((row) => DELIVERY_CHANNELS.map((channel) => ({ notification_id: row.id, channel, status: 'pending' }))),
  );
  return rows.length;
}

/** The building's maintainers whose account is active and not erased, ordered for stable output. */
export async function maintainerRecipients(trx: Knex.Transaction, buildingId: string): Promise<string[]> {
  const rows = (await trx('building_maintainers as m')
    .join('profiles as p', 'p.user_id', 'm.user_id')
    .where('m.building_id', buildingId)
    .where('p.account_status', 'active')
    .whereNull('p.erased_at')
    .orderBy('m.user_id')
    .select('m.user_id')) as Array<{ user_id: string }>;
  return rows.map((r) => r.user_id);
}

/** There is no per-admin recipient list (SRS §10.2): every active Admin is told. */
export async function adminRecipients(trx: Knex.Transaction): Promise<string[]> {
  const rows = (await trx('user_roles as r')
    .join('profiles as p', 'p.user_id', 'r.user_id')
    .where('r.role', 'admin')
    .where('p.account_status', 'active')
    .whereNull('p.erased_at')
    .orderBy('r.user_id')
    .select('r.user_id')) as Array<{ user_id: string }>;
  return rows.map((r) => r.user_id);
}

/** SRS §10.2 event codes written by Phases 9 to 11. N-05 and N-06 (in-app messages) are retired; do not reuse them. */
export const EVENT_VIEWING = 'N-07';
export const EVENT_SPACE_TYPE_UNAVAILABLE = 'N-08';
export const EVENT_REPORT_RECEIVED = 'N-09';
/** N-10 (FR-ADM-003): suspension, reinstatement or photo removal, sent to the affected user. */
export const EVENT_MODERATION = 'N-10';
export const EVENT_MAPS_USAGE = 'N-11';
/** N-12 (FR-PRV-002): a data subject request was received (Admins, requester) or closed (requester). */
export const EVENT_DATA_REQUEST = 'N-12';

/**
 * Release 2 event codes. Ranges: payments N-20..N-29 (P1), assisted search, earnings and visits N-30..N-49 (P2),
 * engagement and advertising N-50..N-69 (P3), storage and video N-70..N-79 (P4), N-80..N-99 spare.
 * Templates live in notifications/templates-<area>.ts. `ck_notif_event` accepts N-01 to N-99
 * (migration 20261219080029).
 */
// Payments and the pass (P1)
export const EVENT_PASS_RECEIPT = 'N-20';
export const EVENT_PASS_EXPIRING = 'N-21';
export const EVENT_PAYMENT_FAILED = 'N-22';
export const EVENT_REFUND_RECORDED = 'N-23';
export const EVENT_RECONCILIATION_ANOMALY = 'N-24';
// Assisted search, earnings, visits and tips (P2). N-34, N-37 to N-39, N-42 and N-45 to N-49 are spare.
export const EVENT_ASSISTED_PAID = 'N-30';
export const EVENT_ASSISTED_ASSIGNED = 'N-31';
export const EVENT_ASSISTED_CANDIDATE = 'N-32';
export const EVENT_ASSISTED_OUTCOME = 'N-33';
export const EVENT_ASSISTED_AGENT = 'N-35';
export const EVENT_ASSISTED_ADMIN = 'N-36';
export const EVENT_EARNING = 'N-40';
export const EVENT_VISITS_DUE = 'N-41';
export const EVENT_VACANCY_REPORT_DECISION = 'N-43';
export const EVENT_REWARD_LANDLORD = 'N-44';
// Engagement and advertising (P3). Renumbered from the design's N-30..N-33.
export const EVENT_VACANCY_ALERT = 'N-50';
export const EVENT_REVIEW_NOTICE = 'N-51';
export const EVENT_ADS_ENDING = 'N-52';
export const EVENT_VIEWING_BOOKING = 'N-53';
// Storage and video (P4)
export const EVENT_STORAGE_BUDGET = 'N-70';

/**
 * Tells every active Admin about `eventCode` at most once per `dedupeKey` (for N-11: threshold and
 * UTC day). The key is stored in the payload, so no schema change is needed; a transaction-scoped
 * advisory lock makes the check-then-insert safe across PM2 instances. Returns the number of rows
 * written (0 when this key was already announced).
 */
export async function notifyAdminsOnce(
  trx: Knex.Transaction,
  eventCode: string,
  dedupeKey: string,
  payload: Record<string, unknown>,
): Promise<number> {
  await trx.raw('SELECT pg_advisory_xact_lock(hashtext(?))', [`notify-once:${eventCode}`]);
  const seen = await trx('notifications')
    .where({ event_code: eventCode })
    .whereRaw("payload->>'dedupeKey' = ?", [dedupeKey])
    .first('id');
  if (seen) return 0;
  return notifyEach(trx, await adminRecipients(trx), eventCode, { ...payload, dedupeKey });
}

/** Same notification to several users, each at most once. */
export const notifyEach = (
  trx: Knex.Transaction,
  userIds: readonly string[],
  eventCode: string,
  payload: Record<string, unknown>,
): Promise<number> =>
  createNotifications(
    trx,
    [...new Set(userIds)].sort().map((userId) => ({ userId, eventCode, payload })),
  );
