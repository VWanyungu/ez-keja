import db from '../../db/knex.js';
import { writeAudit } from '../../lib/audit.js';
import { hasActivePass, hasActivePassRecord, isPassRequired } from '../../lib/entitlement.js';
import { conflict, notFound } from '../../lib/http-error.js';
import { keysetPage, keysetWhere } from '../../lib/keyset.js';
import { getPaymentsPort } from '../payments/port.js';
import { passDurationDays, lockPassChain } from './payment-handler.js';
import type { ListPassesQuery } from './schemas.js';

/** Design 01 D5: a purchase is refused while MORE than this many days of pass remain. */
export const MAX_EXTEND_REMAINING_DAYS = 14;
const DAY_MS = 86_400_000;

async function passPrice(): Promise<{ amountKes: number; durationDays: number }> {
  const row = (await db('settings').where({ key: 'pass_price_kes' }).first('value')) as { value: string | number } | undefined;
  return { amountKes: Number(row?.value ?? 200), durationDays: await passDurationDays(db) };
}

export interface MyPass {
  required: boolean;
  price: { amountKes: number; durationDays: number };
  /** Raw data: a non-revoked pass covers now. */
  active: boolean;
  /** Entitled to gated features right now (switch off, Admin, Azkeja agent or a pass). */
  entitled: boolean;
  current: { startsAt: Date; expiresAt: Date; source: string } | null;
  /** Last pass end, when there is no active pass but there was one. */
  lastExpiredAt: Date | null;
  canPurchase: boolean;
  /** Where the pass would run to after a purchase. */
  extendsTo: Date | null;
  pendingCharge: { id: string; createdAt: Date } | null;
}

/** `chainEnd` is the end of the user's last non-revoked pass, or null. */
export const remainingDays = (chainEnd: Date | null, now = new Date()): number => (chainEnd ? Math.max(0, (new Date(chainEnd).getTime() - now.getTime()) / DAY_MS) : 0);

async function chainEnd(userId: string): Promise<Date | null> {
  const row = (await db('passes').where({ user_id: userId }).whereNull('revoked_at').max({ ends: 'expires_at' }).first()) as { ends: Date | null };
  return row?.ends ?? null;
}

export async function getMyPass(userId: string): Promise<MyPass> {
  const [price, active, entitled, current, ends, pending, lastExpired] = await Promise.all([
    passPrice(),
    hasActivePassRecord(userId),
    hasActivePass(userId),
    db('passes')
      .where({ user_id: userId })
      .whereNull('revoked_at')
      .whereRaw('starts_at <= now() AND now() < expires_at')
      .orderBy('expires_at', 'desc')
      .first('starts_at', 'expires_at', 'source') as Promise<{ starts_at: Date; expires_at: Date; source: string } | undefined>,
    chainEnd(userId),
    db('payment_charges').where({ user_id: userId, purpose: 'pass', status: 'pending' }).first('id', 'created_at') as Promise<{ id: string; created_at: Date } | undefined>,
    db('passes').where({ user_id: userId }).whereNull('revoked_at').whereRaw('expires_at <= now()').max({ ends: 'expires_at' }).first() as Promise<{ ends: Date | null }>,
  ]);
  const canPurchase = !pending && remainingDays(ends) <= MAX_EXTEND_REMAINING_DAYS;
  const base = ends && ends.getTime() > Date.now() ? ends.getTime() : Date.now();
  return {
    required: isPassRequired(),
    price,
    active,
    entitled,
    current: current ? { startsAt: current.starts_at, expiresAt: current.expires_at, source: current.source } : null,
    lastExpiredAt: active ? null : (lastExpired?.ends ?? null),
    canPurchase,
    extendsTo: canPurchase ? new Date(base + price.durationDays * DAY_MS) : null,
    pendingCharge: pending ? { id: pending.id, createdAt: pending.created_at } : null,
  };
}

/** POST /passes/purchase: starts an STK push; the pass appears when the charge settles. */
export async function purchasePass(userId: string, msisdn: string): Promise<{ chargeId: string; status: 'pending' }> {
  const [price, ends] = await Promise.all([passPrice(), chainEnd(userId)]);
  if (remainingDays(ends) > MAX_EXTEND_REMAINING_DAYS) {
    throw conflict(`Your pass still has more than ${MAX_EXTEND_REMAINING_DAYS} days left. You can extend it once it is nearer to ending.`, { code: 'PASS_ALREADY_ACTIVE' });
  }
  return getPaymentsPort().createCharge({ userId, purpose: 'pass', amountKes: price.amountKes, msisdn, referenceId: userId });
}

// ---- Admin ---------------------------------------------------------------------------------------

export async function grantPass(adminId: string, input: { userId: string; days: number; reason: string }): Promise<{ id: string; startsAt: Date; expiresAt: Date }> {
  return db.transaction(async (trx) => {
    const user = await trx('profiles').where({ user_id: input.userId }).whereNull('erased_at').first('user_id');
    if (!user) throw notFound('User not found.', { code: 'USER_NOT_FOUND' });
    await lockPassChain(trx, input.userId);
    const { rows } = (await trx.raw(
      `WITH w AS (SELECT greatest(now(), coalesce((SELECT max(expires_at) FROM passes WHERE user_id = ? AND revoked_at IS NULL), now())) AS starts_at)
       INSERT INTO passes (user_id, source, starts_at, expires_at, granted_by)
       SELECT ?::uuid, 'admin_grant', w.starts_at, w.starts_at + make_interval(days => ?::int), ?::uuid FROM w
       RETURNING id, starts_at, expires_at`,
      [input.userId, input.userId, input.days, adminId],
    )) as { rows: Array<{ id: string; starts_at: Date; expires_at: Date }> };
    const pass = rows[0]!;
    await writeAudit(trx, { actorUserId: adminId, actorType: 'staff', action: 'pass.granted', objectType: 'pass', objectId: pass.id, changes: { userId: input.userId, days: input.days, reason: input.reason } });
    return { id: pass.id, startsAt: pass.starts_at, expiresAt: pass.expires_at };
  });
}

export async function revokePass(adminId: string, passId: string, reason: string): Promise<void> {
  await db.transaction(async (trx) => {
    const n = await trx('passes').where({ id: passId }).whereNull('revoked_at').update({ revoked_at: trx.fn.now(), revoked_reason: reason, revoked_by: adminId });
    if (n === 0) {
      if (!(await trx('passes').where({ id: passId }).first('id'))) throw notFound('Pass not found.', { code: 'PASS_NOT_FOUND' });
      throw conflict('This pass is already revoked.', { code: 'PASS_ALREADY_REVOKED' });
    }
    await writeAudit(trx, { actorUserId: adminId, actorType: 'staff', action: 'pass.revoked', objectType: 'pass', objectId: passId, changes: { reason } });
  });
}

export async function listPasses(q: ListPassesQuery) {
  const query = db('passes as p')
    .join('profiles as pr', 'pr.user_id', 'p.user_id')
    .orderBy('p.created_at', 'desc')
    .orderBy('p.id', 'desc')
    .limit(q.limit + 1)
    .select('p.id', 'p.user_id', 'pr.display_name', 'p.charge_id', 'p.source', 'p.starts_at', 'p.expires_at', 'p.revoked_at', 'p.revoked_reason', 'p.granted_by', 'p.created_at', db.raw('p.created_at::text AS cursor_t'));
  if (q.userId) query.where('p.user_id', q.userId);
  if (q.state === 'revoked') query.whereNotNull('p.revoked_at');
  if (q.state === 'active') query.whereNull('p.revoked_at').whereRaw('p.starts_at <= now() AND now() < p.expires_at');
  if (q.state === 'expired') query.whereNull('p.revoked_at').whereRaw('p.expires_at <= now()');
  const where = keysetWhere('p.created_at', 'p.id', q.cursor);
  if (where) query.whereRaw(where[0], where[1]);
  type Row = { id: string; user_id: string; display_name: string; charge_id: string | null; source: string; starts_at: Date; expires_at: Date; revoked_at: Date | null; revoked_reason: string | null; granted_by: string | null; created_at: Date; cursor_t: string };
  const page = keysetPage((await query) as Row[], q.limit);
  return {
    nextCursor: page.nextCursor,
    items: page.items.map((r) => ({
      id: r.id,
      userId: r.user_id,
      displayName: r.display_name,
      chargeId: r.charge_id,
      source: r.source,
      startsAt: r.starts_at,
      expiresAt: r.expires_at,
      revokedAt: r.revoked_at,
      revokedReason: r.revoked_reason,
      grantedBy: r.granted_by,
      createdAt: r.created_at,
    })),
  };
}
