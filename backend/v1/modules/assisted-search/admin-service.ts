import db from '../../db/knex.js';
import { withTx } from '../../db/tx.js';
import { writeAudit } from '../../lib/audit.js';
import { recordEarning } from '../../lib/earnings.js';
import { conflict, notFound } from '../../lib/http-error.js';
import { keysetPage, keysetWhere } from '../../lib/keyset.js';
import { EVENT_ASSISTED_AGENT, EVENT_ASSISTED_ASSIGNED, EVENT_ASSISTED_OUTCOME } from '../../lib/notify.js';
import type { AuthContext } from '../../middlewares/auth.js';
import { agentLoad, assertAgentCanTake } from './capacity.js';
import { recordSearchRefund } from './refunds.js';
import type { ListSearchesQuery, TermsInput } from './schemas.js';
import { termsDto, type TermsRow } from './service.js';
import { agreementOf, clearLandlordContacts, lockSearch, notFoundSearch, displayNameOf, notifyUsers, stateChanged, transition } from './shared.js';
import { agreementDto, candidatesOf, chargeStatusOf, searchCore, searchRows, timeEntriesOf, viewingsOf } from './views.js';

/** Admin side. Every write is audited (actor type `staff`). */

const audit = (trx: import('knex').Knex.Transaction, auth: AuthContext, action: string, objectId: string, changes: Record<string, unknown>) =>
  writeAudit(trx, { actorUserId: auth.user.id, actorType: 'staff', action, objectType: 'assisted_search', objectId, changes });

export async function listAdminSearches(query: ListSearchesQuery) {
  const conds: string[] = [];
  const binds: unknown[] = [];
  if (query.status) { conds.push('s.status = ?'); binds.push(query.status); }
  if (query.unassigned) conds.push("s.status = 'paid'");
  if (query.overdue) conds.push("s.due_at < now() AND s.status IN ('assigned', 'searching', 'viewings_arranged')");
  if (query.disputed) conds.push('s.disputed_at IS NOT NULL');
  const where = keysetWhere('s.created_at', 's.id', query.cursor);
  if (where) { conds.push(where[0]); binds.push(...where[1]); }
  const rows = await searchRows(db, conds.length ? conds.join(' AND ') : 'true', [...binds, query.limit + 1], 'ORDER BY s.created_at DESC, s.id DESC LIMIT ?');
  const page = keysetPage(rows.map((r) => ({ ...r, id: r.id as string, cursor_t: (r.created_at as Date).toISOString() })), query.limit);
  return { items: page.items.map((r) => searchCore(r, 'staff')), nextCursor: page.nextCursor };
}

export async function getAdminSearch(id: string) {
  const [r] = await searchRows(db, 's.id = ?', [id]);
  if (!r) throw notFoundSearch();
  const contact = (await db('auth_users as u').join('profiles as p', 'p.user_id', 'u.id').where('u.id', r.client_id as string).first('u.email', 'p.phone')) as { email: string; phone: string | null };
  const charges = (await db('assisted_search_charges').where({ search_id: id }).orderBy('created_at').select('charge_id', 'applied_at', 'created_at')) as Array<{ charge_id: string; applied_at: Date | null; created_at: Date }>;
  const timeEntries = await timeEntriesOf(db, id);
  return {
    ...searchCore(r, 'staff'),
    hunterContact: contact,
    agreement: await agreementDto(db, id),
    charges: charges.map((c) => ({ chargeId: c.charge_id, appliedAt: c.applied_at, createdAt: c.created_at })),
    chargeStatus: await chargeStatusOf(db, id, r.status as string),
    candidates: await candidatesOf(db, id, 'staff'),
    viewings: await viewingsOf(db, id),
    timeEntries,
    minutesTotal: timeEntries.reduce((sum, t) => sum + (t.minutes as number), 0),
  };
}

/** Payments that did not fit a search (it was cancelled meanwhile, or a retry paid twice): Admin refunds them by hand. */
export async function listOrphanPayments() {
  const rows = (await db('assisted_search_charges as c').join('assisted_searches as s', 's.id', 'c.search_id')
    .whereNull('c.applied_at').orderBy('c.created_at', 'desc').limit(200)
    .select('c.charge_id', 'c.search_id', 'c.created_at', 's.status', 's.client_id')) as Array<{ charge_id: string; search_id: string; created_at: Date; status: string; client_id: string }>;
  return rows.map((r) => ({ chargeId: r.charge_id, searchId: r.search_id, searchStatus: r.status, clientId: r.client_id, createdAt: r.created_at }));
}

export async function report() {
  const byStatus = (await db('assisted_searches').groupBy('status').select('status').count({ n: 'id' })) as Array<{ status: string; n: string }>;
  const money = (await db.raw(
    `SELECT COALESCE(SUM(a.price_kes), 0)::int AS gross,
            COALESCE((SELECT SUM(refund_kes) FROM assisted_searches), 0)::int AS refunded
       FROM assisted_search_agreements a
      WHERE EXISTS (SELECT 1 FROM assisted_search_charges c WHERE c.search_id = a.search_id AND c.applied_at IS NOT NULL)`,
  )) as { rows: Array<{ gross: number; refunded: number }> };
  const minutes = (await db.raw(
    `SELECT COALESCE(SUM(t.minutes), 0)::int AS total,
            COALESCE(ROUND(SUM(t.minutes)::numeric / NULLIF(COUNT(DISTINCT t.search_id), 0)), 0)::int AS per_search
       FROM assisted_search_time_entries t`,
  )) as { rows: Array<{ total: number; per_search: number }> };
  const { gross, refunded } = money.rows[0]!;
  return {
    byStatus: Object.fromEntries(byStatus.map((r) => [r.status, Number(r.n)])),
    grossKes: gross, refundedKes: refunded, netKes: gross - refunded,
    minutesTotal: minutes.rows[0]!.total, minutesPerSearch: minutes.rows[0]!.per_search,
  };
}

async function assertEligibleAgent(conn: typeof db | import('knex').Knex.Transaction, userId: string): Promise<void> {
  const ok = await conn('profiles as p').join('user_roles as r', 'r.user_id', 'p.user_id')
    .where({ 'p.user_id': userId, 'p.agent_type': 'agent', 'r.role': 'agent', 'p.account_status': 'active' }).whereNull('p.erased_at').first('p.user_id');
  if (!ok) throw conflict('Only an active agent account (not a caretaker) can work assisted searches.', { code: 'AGENT_NOT_ELIGIBLE' });
}

export async function assignSearch(auth: AuthContext, id: string, input: { agentId: string; overrideReason: string | null }) {
  await withTx(async (trx) => {
    const search = await lockSearch(trx, id);
    if (!['paid', 'assigned', 'searching', 'viewings_arranged'].includes(search.status)) throw stateChanged();
    await assertEligibleAgent(trx, input.agentId).catch(() => {
      throw conflict('This person is not an active agent.', { code: 'AGENT_NOT_ENABLED' });
    });
    if (search.agent_id === input.agentId) return;
    const { overridden } = await assertAgentCanTake(trx, input.agentId, { overrideReason: input.overrideReason, searchId: id });
    const agreement = (await agreementOf(trx, id))!;
    const reassign = search.agent_id !== null;
    if (reassign) await trx('assisted_searches').where({ id, status: search.status }).update({ agent_id: input.agentId });
    else {
      await transition(trx, id, ['paid'], 'assigned', {
        agent_id: input.agentId, assigned_at: trx.fn.now(), due_at: trx.raw(`now() + make_interval(days => ${Number(agreement.window_days)})`),
      });
    }
    const due = (await trx('assisted_searches').where({ id }).first('due_at')) as { due_at: Date };
    const agentName = await displayNameOf(trx, input.agentId);
    await notifyUsers(trx, [search.client_id], EVENT_ASSISTED_ASSIGNED, reassign ? 'reassigned' : 'assigned', { searchId: id, agentName, dueAt: due.due_at.toISOString() });
    await notifyUsers(trx, [input.agentId], EVENT_ASSISTED_AGENT, reassign ? 'reassigned' : 'assigned', { searchId: id, areaName: agreement.area_name, dueAt: due.due_at.toISOString() });
    if (reassign) await notifyUsers(trx, [search.agent_id!], EVENT_ASSISTED_AGENT, 'unassigned', { searchId: id });
    await audit(trx, auth, 'assisted_search.assign', id, { agentId: input.agentId, previousAgentId: search.agent_id, overrideReason: overridden ? input.overrideReason : null });
  });
  return getAdminSearch(id);
}

/** nothing found -> refunded (agent pay accrues now), or completed -> refunded after a dispute (agent pay stays, D4). */
export async function refundSearch(auth: AuthContext, id: string, input: { amountKes: number; reason: string }) {
  await withTx(async (trx) => {
    const search = await lockSearch(trx, id);
    const fromPending = search.status === 'refund_pending';
    if (!fromPending && !(search.status === 'completed' && search.disputed_at)) {
      throw conflict('A refund is possible for a nothing-found search, or a completed search the hunter disputed.', { code: 'REFUND_NOT_ALLOWED' });
    }
    const refund = await recordSearchRefund(trx, search, input.amountKes, input.reason, auth.user.id);
    await transition(trx, id, [search.status], 'refunded', { ...refund, closed_at: search.closed_at ?? trx.fn.now() });
    if (fromPending) await recordEarning(trx, { userId: search.agent_id!, kind: 'assisted_search', sourceType: 'assisted_search', sourceId: id });
    await clearLandlordContacts(trx, id);
    const agreement = (await agreementOf(trx, id))!;
    await notifyUsers(trx, [search.client_id], EVENT_ASSISTED_OUTCOME, fromPending ? 'nothing_found' : 'refunded', {
      searchId: id, refundKes: input.amountKes, retainedKes: agreement.price_kes - input.amountKes,
    });
    await audit(trx, auth, 'assisted_search.refund', id, { amountKes: input.amountKes, reason: input.reason, from: search.status });
  });
  return getAdminSearch(id);
}

export async function rejectOutcome(auth: AuthContext, id: string, reason: string | null) {
  await withTx(async (trx) => {
    const search = await lockSearch(trx, id);
    await transition(trx, id, ['refund_pending'], 'searching', { outcome: null, outcome_summary: null, outcome_at: null });
    await notifyUsers(trx, [search.agent_id!], EVENT_ASSISTED_AGENT, 'outcome_rejected', { searchId: id, reason });
    await audit(trx, auth, 'assisted_search.reject_outcome', id, { reason });
  });
  return getAdminSearch(id);
}

/** Admin cancel of any open search. Paid and assigned default to a full refund; later ones refund only what Admin chooses. */
export async function adminCancel(auth: AuthContext, id: string, input: { reason: string; refundKes: number | null; payAgent: boolean }) {
  await withTx(async (trx) => {
    const search = await lockSearch(trx, id);
    if (!['draft', 'awaiting_payment', 'paid', 'assigned', 'searching', 'viewings_arranged'].includes(search.status)) throw stateChanged();
    const early = search.status === 'paid' || search.status === 'assigned';
    const amount = input.refundKes ?? (early ? (await agreementOf(trx, id))!.price_kes : 0);
    const refund = amount > 0 ? await recordSearchRefund(trx, search, amount, input.reason, auth.user.id) : {};
    await transition(trx, id, [search.status], 'cancelled', { cancel_reason: input.reason, cancelled_by: auth.user.id, closed_at: trx.fn.now(), ...refund });
    if (input.payAgent && search.agent_id) await recordEarning(trx, { userId: search.agent_id, kind: 'assisted_search', sourceType: 'assisted_search', sourceId: id });
    await clearLandlordContacts(trx, id);
    if (search.agent_id) await notifyUsers(trx, [search.agent_id], EVENT_ASSISTED_AGENT, 'search_cancelled', { searchId: id });
    if (search.status !== 'draft') await notifyUsers(trx, [search.client_id], EVENT_ASSISTED_OUTCOME, 'cancelled', { searchId: id, refundKes: amount || null, reason: input.reason });
    await audit(trx, auth, 'assisted_search.cancel', id, { reason: input.reason, refundKes: amount, payAgent: input.payAgent, from: search.status });
  });
  return getAdminSearch(id);
}

// ---- agents' capacity ------------------------------------------------------------------------------------

export async function listAssistedAgents() {
  const rows = (await db('assisted_agents as a').join('profiles as p', 'p.user_id', 'a.user_id').orderBy('p.display_name').select('a.user_id', 'p.display_name')) as Array<{ user_id: string; display_name: string }>;
  return Promise.all(rows.map(async (r) => ({ userId: r.user_id, displayName: r.display_name, ...(await loadDto(r.user_id)) })));
}

async function loadDto(userId: string) {
  const load = await agentLoad(db, userId);
  return load
    ? { configured: true, isActive: load.isActive, maxOpen: load.maxOpen, weeklyMinutesCap: load.weeklyMinutesCap, open: load.open, minutesThisWeek: load.minutesThisWeek }
    : { configured: false, isActive: false, ...(await defaults()), open: 0, minutesThisWeek: 0 };
}

async function defaults() {
  const rows = (await db('settings').whereIn('key', ['assisted_default_max_open', 'assisted_default_weekly_minutes']).select('key', 'value')) as Array<{ key: string; value: number }>;
  const v = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return { maxOpen: v.assisted_default_max_open ?? 3, weeklyMinutesCap: v.assisted_default_weekly_minutes ?? 480 };
}

export async function getAssistedAgent(userId: string) {
  const user = await db('profiles').where({ user_id: userId }).first('display_name');
  if (!user) throw notFound('User not found.', { code: 'USER_NOT_FOUND' });
  return { userId, displayName: user.display_name as string, ...(await loadDto(userId)) };
}

export async function putAssistedAgent(auth: AuthContext, userId: string, input: { isActive: boolean; maxOpen?: number; weeklyMinutesCap?: number }) {
  await assertEligibleAgent(db, userId);
  const d = await defaults();
  await db.transaction(async (trx) => {
    const before = await agentLoad(trx, userId);
    const maxOpen = input.maxOpen ?? before?.maxOpen ?? d.maxOpen;
    const weeklyMinutesCap = input.weeklyMinutesCap ?? before?.weeklyMinutesCap ?? d.weeklyMinutesCap;
    await trx.raw(
      `INSERT INTO assisted_agents (user_id, is_active, max_open, weekly_minutes_cap) VALUES (?, ?, ?, ?)
       ON CONFLICT (user_id) DO UPDATE SET is_active = EXCLUDED.is_active, max_open = EXCLUDED.max_open, weekly_minutes_cap = EXCLUDED.weekly_minutes_cap`,
      [userId, input.isActive, maxOpen, weeklyMinutesCap],
    );
    await writeAudit(trx, {
      actorUserId: auth.user.id, actorType: 'staff', action: 'assisted_agent.set', objectType: 'user', objectId: userId,
      changes: { before: before ? { isActive: before.isActive, maxOpen: before.maxOpen, weeklyMinutesCap: before.weeklyMinutesCap } : null, after: { isActive: input.isActive, maxOpen, weeklyMinutesCap } },
    });
  });
  return getAssistedAgent(userId);
}

// ---- terms -----------------------------------------------------------------------------------------------

export async function listTerms() {
  return ((await db('assisted_search_terms').orderBy('effective_at', 'desc').orderBy('created_at', 'desc')) as TermsRow[]).map(termsDto);
}

/** Terms are append-only: a new version replaces the old one for new searches, and agreements keep the version they accepted. */
export async function publishTerms(auth: AuthContext, input: TermsInput) {
  try {
    return await db.transaction(async (trx) => {
      const [row] = (await trx('assisted_search_terms')
        .insert({
          version: input.version, price_kes: input.priceKes, refund_kes: input.refundKes, max_viewings: input.maxViewings, window_days: input.windowDays,
          body_en: input.bodyEn, body_sw: input.bodySw, published_by: auth.user.id, ...(input.effectiveAt ? { effective_at: input.effectiveAt } : {}),
        })
        .returning('*')) as TermsRow[];
      await writeAudit(trx, { actorUserId: auth.user.id, actorType: 'staff', action: 'assisted_terms.publish', objectType: 'assisted_search_terms', objectId: row!.id, changes: { version: input.version, priceKes: input.priceKes, refundKes: input.refundKes } });
      return termsDto(row!);
    });
  } catch (err) {
    if ((err as { constraint?: string }).constraint === 'ux_terms_version') throw conflict('That version name is already used.', { code: 'TERMS_VERSION_EXISTS' });
    throw err;
  }
}
