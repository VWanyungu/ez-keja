import db from '../../db/knex.js';
import { withTx } from '../../db/tx.js';
import { writeAudit } from '../../lib/audit.js';
import { balanceOf, reverseEntry } from '../../lib/earnings.js';
import { badRequest, conflict, notFound } from '../../lib/http-error.js';
import { keysetPage, keysetWhere } from '../../lib/keyset.js';
import { EVENT_EARNING, notifyEach } from '../../lib/notify.js';
import type { AuthContext } from '../../middlewares/auth.js';
import type { EarningsQuery, PayoutInput } from './schemas.js';

type Row = Record<string, unknown>;

const entryDto = (r: Row) => ({
  id: r.id, kind: r.kind, amountKes: r.amount_kes, sourceType: r.source_type ?? null, sourceId: r.source_id ?? null,
  buildingId: r.building_id ?? null, buildingName: r.building_name ?? null, reversalOf: r.reversal_of ?? null, note: r.note ?? null, createdAt: r.created_at,
});

const payoutDto = (r: Row) => ({
  id: r.id, amountKes: r.amount_kes, mpesaReceipt: r.mpesa_receipt, paidAt: r.paid_at, periodFrom: r.period_from ?? null, periodTo: r.period_to ?? null,
  note: r.note ?? null, voidedAt: r.voided_at ?? null, voidReason: r.void_reason ?? null, createdAt: r.created_at,
});

/** One user's ledger: balance, a page of entries (newest first) and the payouts of the period. Own data only, or any user for Admin. */
export async function ledgerOf(userId: string, { limit, cursor, from, toExclusive }: EarningsQuery) {
  const where = keysetWhere('e.created_at', 'e.id', cursor);
  const entries = (await db('earning_entries as e').leftJoin('buildings as b', 'b.id', 'e.building_id')
    .where('e.user_id', userId)
    .modify((q) => {
      if (from) q.where('e.created_at', '>=', from);
      if (toExclusive) q.where('e.created_at', '<', toExclusive);
      if (where) q.whereRaw(where[0], where[1]);
    })
    .orderBy('e.created_at', 'desc').orderBy('e.id', 'desc').limit(limit + 1)
    .select('e.*', 'b.name as building_name', db.raw('e.created_at::text AS cursor_t'))) as Array<Row & { id: string; cursor_t: string }>;
  const payouts = (await db('earning_payouts').where({ user_id: userId })
    .modify((q) => {
      if (from) q.where('paid_at', '>=', from);
      if (toExclusive) q.where('paid_at', '<', toExclusive);
    })
    .orderBy('paid_at', 'desc').limit(100)) as Row[];
  const page = keysetPage(entries, limit);
  return { balance: await balanceOf(db, userId), entries: page.items.map(entryDto), payouts: payouts.map(payoutDto), nextCursor: page.nextCursor };
}

export const myEarnings = (auth: AuthContext, query: EarningsQuery) => ledgerOf(auth.user.id, query);

export async function userLedger(userId: string, query: EarningsQuery) {
  const user = await db('profiles').where({ user_id: userId }).first('display_name');
  if (!user) throw notFound('User not found.', { code: 'USER_NOT_FOUND' });
  return { userId, displayName: user.display_name as string, ...(await ledgerOf(userId, query)) };
}

export interface SummaryUser {
  userId: string;
  displayName: string | null;
  byKind: Record<string, { earnedKes: number; reversedKes: number }>;
  earnedKes: number;
  reversedKes: number;
  paidKes: number;
  balanceKes: number;
}

/** Per user and kind for the period; the balance is always the current one. `flags` lists approvals that were revoked after they paid. */
export async function summary({ from, toExclusive }: Pick<EarningsQuery, 'from' | 'toExclusive'>) {
  const range = (q: import('knex').Knex.QueryBuilder, col: string) => {
    if (from) q.where(col, '>=', from);
    if (toExclusive) q.where(col, '<', toExclusive);
  };
  const entries = (await db('earning_entries').modify((q) => range(q, 'created_at')).groupBy('user_id', 'kind').select('user_id', 'kind')
    .select(db.raw('COALESCE(SUM(amount_kes) FILTER (WHERE amount_kes > 0), 0)::int AS earned'), db.raw('COALESCE(-SUM(amount_kes) FILTER (WHERE amount_kes < 0), 0)::int AS reversed'))) as Array<{ user_id: string; kind: string; earned: number; reversed: number }>;
  const paid = (await db('earning_payouts').whereNull('voided_at').modify((q) => range(q, 'paid_at')).groupBy('user_id').select('user_id').sum({ n: 'amount_kes' })) as Array<{ user_id: string; n: string }>;
  const ids = [...new Set([...entries.map((e) => e.user_id), ...paid.map((p) => p.user_id)])];
  const names = new Map(((await db('profiles').whereIn('user_id', ids).select('user_id', 'display_name')) as Array<{ user_id: string; display_name: string }>).map((p) => [p.user_id, p.display_name]));
  const balances = new Map(((await db('earning_balances_v').whereIn('user_id', ids)) as Array<{ user_id: string; balance_kes: number }>).map((b) => [b.user_id, b.balance_kes]));
  const users = new Map<string, SummaryUser>(ids.map((id) => [id, { userId: id, displayName: names.get(id) ?? null, byKind: {}, earnedKes: 0, reversedKes: 0, paidKes: 0, balanceKes: balances.get(id) ?? 0 }]));
  for (const e of entries) {
    const u = users.get(e.user_id)!;
    u.byKind[e.kind] = { earnedKes: e.earned, reversedKes: e.reversed };
    u.earnedKes += e.earned;
    u.reversedKes += e.reversed;
  }
  for (const p of paid) users.get(p.user_id)!.paidKes = Number(p.n);
  const flags = (await db('earning_entries as e').join('verification_cases as c', 'c.id', 'e.source_id')
    .where({ 'e.kind': 'building_approved', 'c.status': 'revoked' }).whereNull('e.reversal_of')
    .whereNotExists(db('earning_entries as r').whereRaw('r.reversal_of = e.id').select(db.raw('1')))
    .select('e.id as entryId', 'e.user_id as userId', 'e.building_id as buildingId', 'c.id as caseId')) as Array<Row>;
  const list = [...users.values()].sort((a, b) => (a.displayName ?? '').localeCompare(b.displayName ?? ''));
  return { users: list, totals: { earnedKes: sum(list, 'earnedKes'), reversedKes: sum(list, 'reversedKes'), paidKes: sum(list, 'paidKes'), balanceKes: sum(list, 'balanceKes') }, flags };
}

const sum = (list: SummaryUser[], key: 'earnedKes' | 'reversedKes' | 'paidKes' | 'balanceKes') => list.reduce((t, u) => t + u[key], 0);

/** Record that Admin paid someone by M-Pesa. Nothing is sent from here. Under a per-user advisory lock, refuses more than the balance. */
export async function recordPayout(auth: AuthContext, input: PayoutInput) {
  return withTx(async (trx) => {
    await trx.raw('SELECT pg_advisory_xact_lock(hashtext(?))', [`earning-payout:${input.userId}`]);
    const profile = (await trx('profiles').where({ user_id: input.userId }).first('phone', 'erased_at')) as { phone: string | null; erased_at: Date | null } | undefined;
    if (!profile || profile.erased_at) throw notFound('User not found.', { code: 'USER_NOT_FOUND' });
    if (!profile.phone) throw badRequest('This person has no phone number on their profile.', { code: 'PAYEE_HAS_NO_PHONE' });
    const { balanceKes } = await balanceOf(trx, input.userId);
    if (input.amountKes > balanceKes) {
      throw conflict(`The payout exceeds the balance of KES ${balanceKes}.`, { code: 'PAYOUT_EXCEEDS_BALANCE', data: { balanceKes } });
    }
    const { rows } = (await trx.raw(
      `INSERT INTO earning_payouts (user_id, amount_kes, msisdn, mpesa_receipt, paid_at, period_from, period_to, note, recorded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (mpesa_receipt) DO NOTHING RETURNING id`,
      [input.userId, input.amountKes, profile.phone, input.mpesaReceipt, input.paidAt, input.periodFrom, input.periodTo, input.note, auth.user.id],
    )) as { rows: Array<{ id: string }> };
    if (!rows[0]) throw conflict('That M-Pesa receipt is already recorded.', { code: 'RECEIPT_ALREADY_RECORDED' });
    await notifyEach(trx, [input.userId], EVENT_EARNING, { kind: 'payout_recorded', amountKes: input.amountKes });
    await writeAudit(trx, { actorUserId: auth.user.id, actorType: 'staff', action: 'earning_payout.record', objectType: 'earning_payout', objectId: rows[0].id, changes: { userId: input.userId, amountKes: input.amountKes, mpesaReceipt: input.mpesaReceipt } });
    return { id: rows[0].id, balanceKes: balanceKes - input.amountKes };
  });
}

/** A void is a second recorded decision (never a delete); the amount counts towards the balance again. */
export async function voidPayout(auth: AuthContext, payoutId: string, reason: string) {
  return withTx(async (trx) => {
    const p = (await trx('earning_payouts').where({ id: payoutId }).forUpdate().first('id', 'user_id', 'voided_at')) as { id: string; user_id: string; voided_at: Date | null } | undefined;
    if (!p) throw notFound('Payout not found.', { code: 'PAYOUT_NOT_FOUND' });
    if (p.voided_at) throw conflict('This payout was already voided.', { code: 'ALREADY_VOIDED' });
    await trx('earning_payouts').where({ id: payoutId }).update({ voided_at: trx.fn.now(), voided_by: auth.user.id, void_reason: reason });
    await writeAudit(trx, { actorUserId: auth.user.id, actorType: 'staff', action: 'earning_payout.void', objectType: 'earning_payout', objectId: payoutId, changes: { reason } });
    return { id: payoutId, balance: await balanceOf(trx, p.user_id) };
  });
}

export async function reverseEarning(auth: AuthContext, entryId: string, reason: string) {
  return withTx(async (trx) => {
    const reversal = await reverseEntry(trx, entryId, { actorUserId: auth.user.id, note: reason });
    await writeAudit(trx, { actorUserId: auth.user.id, actorType: 'staff', action: 'earning_entry.reverse', objectType: 'earning_entry', objectId: entryId, changes: { reason, reversalId: reversal.id } });
    return { id: reversal.id, balance: await balanceOf(trx, reversal.userId) };
  });
}

export async function adjust(auth: AuthContext, input: { userId: string; amountKes: number; note: string }) {
  return withTx(async (trx) => {
    if (!(await trx('profiles').where({ user_id: input.userId }).first('user_id'))) throw notFound('User not found.', { code: 'USER_NOT_FOUND' });
    const [row] = (await trx('earning_entries').insert({ user_id: input.userId, kind: 'adjustment', amount_kes: input.amountKes, note: input.note, created_by: auth.user.id }).returning('id')) as Array<{ id: string }>;
    await notifyEach(trx, [input.userId], EVENT_EARNING, { kind: 'adjustment', amountKes: input.amountKes, reason: input.note });
    await writeAudit(trx, { actorUserId: auth.user.id, actorType: 'staff', action: 'earning_entry.adjust', objectType: 'earning_entry', objectId: row!.id, changes: { userId: input.userId, amountKes: input.amountKes, note: input.note } });
    return { id: row!.id, balance: await balanceOf(trx, input.userId) };
  });
}
