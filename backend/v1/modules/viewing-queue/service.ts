import type { Knex } from 'knex';
import db from '../../db/knex.js';
import { withTx } from '../../db/tx.js';
import { writeAudit } from '../../lib/audit.js';
import { requireEntitlement } from '../../lib/entitlement.js';
import { withBuildingLock } from '../../lib/catalogue.js';
import { assertOpenForContact, isMaintainerOf, lockSpaceTypeContext } from '../../lib/engagement.js';
import { notifyBooking } from '../../lib/engagement-events.js';
import { readSettings } from '../../lib/engagement-settings.js';
import { conflict, forbidden, notFound } from '../../lib/http-error.js';
import { loadBuildingAccess } from '../../lib/maintainer.js';
import { EVENT_VIEWING, maintainerRecipients, notifyEach } from '../../lib/notify.js';
import { assertPubliclyAvailable, availabilitySelectSql } from '../../lib/public-catalogue.js';
import type { AuthContext } from '../../middlewares/auth.js';
import { isPriority, orderQueue, type QueueItem } from './order.js';
import { BOOKING_CUTOFF_MIN, BOOKING_MAX_DAYS_AHEAD, type CreateSessionInput } from './schemas.js';

type Conn = Knex | Knex.Transaction;

export const QUEUE_SETTING_DEFAULTS = {
  viewing_arrival_grace_min: 15,
  viewing_noshow_limit: 3,
  viewing_noshow_block_days: 14,
  viewing_max_upcoming: 3,
  viewing_priority_streak: 3,
};

// ---- sessions ----------------------------------------------------------------------------------

interface SessionRow {
  id: string;
  building_id: string;
  starts_at: Date;
  ends_at: Date;
  slot_minutes: number;
  capacity_per_slot: number;
  priority_enabled: boolean;
  status: 'open' | 'cancelled';
  cancelled_at: Date | null;
  created_by: string;
  created_at: Date;
}

export interface SessionView {
  id: string;
  buildingId: string;
  startsAt: Date;
  endsAt: Date;
  slotMinutes: number;
  capacityPerSlot: number;
  priorityEnabled: boolean;
  status: 'open' | 'cancelled';
  cancelledAt: Date | null;
  createdAt: Date;
}

const toSession = (r: SessionRow): SessionView => ({
  id: r.id,
  buildingId: r.building_id,
  startsAt: r.starts_at,
  endsAt: r.ends_at,
  slotMinutes: r.slot_minutes,
  capacityPerSlot: r.capacity_per_slot,
  priorityEnabled: r.priority_enabled,
  status: r.status,
  cancelledAt: r.cancelled_at,
  createdAt: r.created_at,
});

async function loadSession(conn: Conn, id: string, lock = false): Promise<SessionRow> {
  const q = conn('viewing_sessions').where({ id });
  if (lock) q.forUpdate();
  const row = (await q.first()) as SessionRow | undefined;
  if (!row) throw notFound('Viewing session not found.', { code: 'SESSION_NOT_FOUND' });
  return row;
}

const sessionClosed = () => conflict('This viewing session is closed.', { code: 'SESSION_CLOSED' });

/** Maintainers of the building or an Admin may create sessions (BR6); the building must be on display. */
export async function createSession(auth: AuthContext, buildingId: string, input: CreateSessionInput): Promise<SessionView> {
  return withBuildingLock(auth, buildingId, async ({ trx, access }) => {
    const building = (await trx('buildings').where({ id: buildingId }).first('status', 'viewing_priority_agreed')) as {
      status: string;
      viewing_priority_agreed: boolean;
    };
    if (building.status !== 'published') throw conflict('This building is not published.', { code: 'BUILDING_UNAVAILABLE' });
    const clash = await trx('viewing_sessions')
      .where({ building_id: buildingId, status: 'open' })
      .where('starts_at', '<', input.endsAt)
      .where('ends_at', '>', input.startsAt)
      .first('id');
    if (clash) throw conflict('Another open session overlaps this time.', { code: 'SESSION_OVERLAP' });
    const [row] = (await trx('viewing_sessions')
      .insert({
        building_id: buildingId,
        created_by: auth.user.id,
        starts_at: input.startsAt,
        ends_at: input.endsAt,
        slot_minutes: input.slotMinutes,
        capacity_per_slot: input.capacityPerSlot,
        // Copied now so a later change cannot reorder people already waiting (design D3).
        priority_enabled: building.viewing_priority_agreed,
      })
      .returning('*')) as SessionRow[];
    if (access.actsAsStaff) {
      await writeAudit(trx, { actorUserId: auth.user.id, actorType: 'staff', action: 'viewing_session.create', objectType: 'viewing_session', objectId: row!.id, buildingId });
    }
    return toSession(row!);
  });
}

export async function listSessions(auth: AuthContext, buildingId: string, range: { from: string | null; to: string | null }): Promise<SessionView[]> {
  await requireEntitlement(auth.user.id, 'viewing', { buildingId });
  const { rows } = (await db.raw(`SELECT ${availabilitySelectSql('b')} FROM buildings b WHERE b.id = ?`, [buildingId])) as { rows: Parameters<typeof assertPubliclyAvailable>[0][] };
  const maintains = auth.roles.includes('admin') || (await isMaintainerOf(db, buildingId, auth.user.id));
  if (!maintains) assertPubliclyAvailable(rows[0]);
  else if (!rows[0]) throw notFound('Building not found.', { code: 'BUILDING_NOT_FOUND' });
  const q = db('viewing_sessions').where({ building_id: buildingId, status: 'open' }).orderBy('starts_at').limit(100);
  q.where('ends_at', '>', range.from ?? db.fn.now());
  if (range.to) q.where('starts_at', '<', range.to);
  return ((await q) as SessionRow[]).map(toSession);
}

export interface SlotView {
  startsAt: string;
  remaining: number;
}

/** Bookable slots: on the grid, at least the cutoff ahead, within 30 days, with the free places left. */
export async function listSlots(auth: AuthContext, sessionId: string, now = Date.now()): Promise<SlotView[]> {
  const s = await loadSession(db, sessionId);
  await requireEntitlement(auth.user.id, 'viewing', { buildingId: s.building_id });
  if (s.status !== 'open') return [];
  const taken = (await db('viewing_requests')
    .where({ session_id: sessionId, status: 'accepted' })
    .groupBy('requested_for')
    .select('requested_for', db.raw('count(*)::int AS n'))) as Array<{ requested_for: Date; n: number }>;
  const used = new Map(taken.map((t) => [t.requested_for.getTime(), t.n]));
  const out: SlotView[] = [];
  const step = s.slot_minutes * 60_000;
  for (let t = s.starts_at.getTime(); t + step <= s.ends_at.getTime(); t += step) {
    if (t < now + BOOKING_CUTOFF_MIN * 60_000 || t > now + BOOKING_MAX_DAYS_AHEAD * 86_400_000) continue;
    out.push({ startsAt: new Date(t).toISOString(), remaining: Math.max(s.capacity_per_slot - (used.get(t) ?? 0), 0) });
  }
  return out;
}

const maxSlotLoad = async (trx: Conn, sessionId: string): Promise<number> => {
  const row = (await trx('viewing_requests')
    .where({ session_id: sessionId, status: 'accepted' })
    .groupBy('requested_for')
    .select(db.raw('count(*)::int AS n'))
    .orderBy('n', 'desc')
    .first()) as { n: number } | undefined;
  return row?.n ?? 0;
};

export async function patchSession(auth: AuthContext, sessionId: string, input: { endsAt?: string; capacityPerSlot?: number }, now = Date.now()): Promise<SessionView> {
  const existing = await loadSession(db, sessionId);
  return withBuildingLock(auth, existing.building_id, async ({ trx, access }) => {
    const s = await loadSession(trx, sessionId, true);
    if (s.status !== 'open') throw sessionClosed();
    if (s.starts_at.getTime() <= now) throw conflict('This session has already started.', { code: 'SESSION_STARTED' });
    const patch: Record<string, unknown> = {};
    if (input.endsAt !== undefined) {
      const end = Date.parse(input.endsAt);
      const start = s.starts_at.getTime();
      if (end - start < s.slot_minutes * 60_000 || end - start > 8 * 3_600_000) {
        throw conflict('The new end must leave at least one slot and at most 8 hours.', { code: 'INVALID_WINDOW' });
      }
      const beyond = await trx('viewing_requests')
        .where({ session_id: sessionId, status: 'accepted' })
        .whereRaw(`requested_for + make_interval(mins => ?) > ?::timestamptz`, [s.slot_minutes, input.endsAt])
        .first('id');
      if (beyond) throw conflict('Hunters have booked slots after the new end.', { code: 'SESSION_HAS_BOOKINGS' });
      patch.ends_at = input.endsAt;
    }
    if (input.capacityPerSlot !== undefined) {
      if (input.capacityPerSlot < (await maxSlotLoad(trx, sessionId))) {
        throw conflict('A slot already has more bookings than this capacity.', { code: 'CAPACITY_BELOW_BOOKINGS' });
      }
      patch.capacity_per_slot = input.capacityPerSlot;
    }
    const [row] = (await trx('viewing_sessions').where({ id: sessionId }).update(patch).returning('*')) as SessionRow[];
    if (access.actsAsStaff) {
      await writeAudit(trx, { actorUserId: auth.user.id, actorType: 'staff', action: 'viewing_session.update', objectType: 'viewing_session', objectId: sessionId, buildingId: s.building_id, changes: patch });
    }
    return toSession(row!);
  });
}

/** Cancels the session, its bookings (reason `maintainer`) and tells each hunter once (N-53). */
export async function cancelSession(auth: AuthContext, sessionId: string, input: { reason: string | null }): Promise<SessionView & { cancelledBookings: number }> {
  const existing = await loadSession(db, sessionId);
  return withBuildingLock(auth, existing.building_id, async ({ trx, access }) => {
    const s = await loadSession(trx, sessionId, true);
    if (s.status !== 'open') throw sessionClosed();
    const [row] = (await trx('viewing_sessions').where({ id: sessionId }).update({ status: 'cancelled', cancelled_at: trx.fn.now() }).returning('*')) as SessionRow[];
    const cancelled = (await trx('viewing_requests')
      .where({ session_id: sessionId })
      .whereIn('status', ['requested', 'accepted', 'counter_proposed'])
      .update({ status: 'cancelled', cancelled_by: auth.user.id, cancelled_at: trx.fn.now(), cancel_reason: 'maintainer' })
      .returning(['id', 'client_id', 'space_type_id', 'requested_for'])) as Array<{ id: string; client_id: string; space_type_id: string; requested_for: Date }>;
    await trx('viewing_queue_entries').where({ session_id: sessionId, status: 'waiting' }).update({ status: 'cancelled', finished_at: trx.fn.now() });
    const info = await buildingAndTypes(trx, s.building_id, cancelled.map((c) => c.space_type_id));
    for (const c of cancelled) {
      await notifyBooking(trx, c.client_id, {
        kind: 'session_cancelled',
        viewingId: c.id,
        sessionId,
        buildingId: s.building_id,
        buildingName: info.buildingName,
        spaceTypeName: info.types.get(c.space_type_id) ?? null,
        slotStart: c.requested_for.toISOString(),
        reason: input.reason,
      });
    }
    if (access.actsAsStaff) {
      await writeAudit(trx, { actorUserId: auth.user.id, actorType: 'staff', action: 'viewing_session.cancel', objectType: 'viewing_session', objectId: sessionId, buildingId: s.building_id, changes: { reason: input.reason, cancelledBookings: cancelled.length } });
    }
    return { ...toSession(row!), cancelledBookings: cancelled.length };
  });
}

async function buildingAndTypes(conn: Conn, buildingId: string, spaceTypeIds: string[]) {
  const b = (await conn('buildings').where({ id: buildingId }).first('name')) as { name: string };
  const types = new Map<string, string>();
  if (spaceTypeIds.length > 0) {
    for (const r of (await conn('space_types').whereIn('id', spaceTypeIds).select('id', 'name')) as Array<{ id: string; name: string }>) types.set(r.id, r.name);
  }
  return { buildingName: b.name, types };
}

/**
 * "Landlord agrees to priority" (BR6, owner decision): ticked only by an Azkeja agent or an Admin, after the landlord
 * agreed outside the system. Audited. Existing sessions keep the value they were created with.
 */
export async function setViewingPriority(auth: AuthContext, buildingId: string, input: { priorityForBookings: boolean }): Promise<{ priorityForBookings: boolean }> {
  const isAdmin = auth.roles.includes('admin');
  const isAgent = auth.roles.includes('agent') && auth.profile.agentType === 'agent';
  if (!isAdmin && !isAgent) {
    throw forbidden('Only an agent or an Admin can record the landlord\'s agreement to priority.', { code: 'PRIORITY_NOT_ALLOWED' });
  }
  return withBuildingLock(auth, buildingId, async ({ trx }) => {
    const before = (await trx('buildings').where({ id: buildingId }).first('viewing_priority_agreed')) as { viewing_priority_agreed: boolean };
    await trx('buildings').where({ id: buildingId }).update({
      viewing_priority_agreed: input.priorityForBookings,
      viewing_priority_agreed_at: input.priorityForBookings ? trx.fn.now() : null,
    });
    await writeAudit(trx, {
      actorUserId: auth.user.id,
      actorType: isAdmin ? 'staff' : 'user',
      action: 'building.viewing_priority',
      objectType: 'building',
      objectId: buildingId,
      buildingId,
      changes: { before: before.viewing_priority_agreed, after: input.priorityForBookings },
    });
    return { priorityForBookings: input.priorityForBookings };
  });
}

// ---- queue view --------------------------------------------------------------------------------

type EntryStatus = 'waiting' | 'called' | 'viewed' | 'no_show' | 'cancelled';

interface EntryRow {
  id: string;
  kind: 'booking' | 'walk_in';
  status: EntryStatus;
  viewing_request_id: string | null;
  walk_in_label: string | null;
  arrived_at: Date | null;
  called_at: Date | null;
  finished_at: Date | null;
  client_id: string | null;
  slot_start: Date | null;
  request_status: string | null;
  display_name: string | null;
  space_type_name: string | null;
}

/** A booking still "waiting" whose request is no longer accepted (cancelled, fully let) is cancelled. */
const effectiveStatus = (e: EntryRow): EntryStatus => (e.kind === 'booking' && e.status === 'waiting' && e.request_status !== 'accepted' ? 'cancelled' : e.status);

async function loadEntries(conn: Conn, sessionId: string): Promise<EntryRow[]> {
  const { rows } = (await conn.raw(
    `SELECT e.id, e.kind, e.status, e.viewing_request_id, e.walk_in_label, e.arrived_at, e.called_at, e.finished_at,
            v.client_id, v.requested_for AS slot_start, v.status AS request_status, p.display_name,
            st.name AS space_type_name
       FROM viewing_queue_entries e
       LEFT JOIN viewing_requests v ON v.id = e.viewing_request_id
       LEFT JOIN profiles p ON p.user_id = v.client_id
       LEFT JOIN space_types st ON st.id = COALESCE(e.space_type_id, v.space_type_id)
      WHERE e.session_id = ?`,
    [sessionId],
  )) as { rows: EntryRow[] };
  return rows;
}

const toItem = (e: EntryRow, arrivedAt: number): QueueItem => ({ id: e.id, kind: e.kind, slotStart: e.slot_start?.getTime() ?? null, arrivedAt });

interface QueueState {
  order: QueueItem[];
  opts: { priorityEnabled: boolean; streak: number; graceMs: number };
  entries: EntryRow[];
}

async function computeQueue(conn: Conn, session: SessionRow, entries?: EntryRow[], extra?: QueueItem): Promise<QueueState> {
  const s = await readSettings(conn, QUEUE_SETTING_DEFAULTS);
  const rows = entries ?? (await loadEntries(conn, session.id));
  const waiting = rows.filter((e) => effectiveStatus(e) === 'waiting' && e.arrived_at).map((e) => toItem(e, e.arrived_at!.getTime()));
  const history = rows
    .filter((e) => e.called_at && ['called', 'viewed', 'no_show'].includes(e.status))
    .sort((a, b) => a.called_at!.getTime() - b.called_at!.getTime())
    .map((e) => toItem(e, e.arrived_at?.getTime() ?? e.called_at!.getTime()));
  const opts = { priorityEnabled: session.priority_enabled, streak: s.viewing_priority_streak, graceMs: s.viewing_arrival_grace_min * 60_000 };
  return { order: orderQueue(extra ? [...waiting, extra] : waiting, { ...opts, calledHistory: history }), opts, entries: rows };
}

export interface QueuePosition {
  status: string;
  sessionId: string | null;
  slotStart: Date | null;
  /** 1-based place among the people who have arrived; null once called or finished. */
  position: number | null;
  ahead: number | null;
  priority: boolean;
}

/** What a hunter sees: place and number ahead, never other names. A booking that has not arrived is ranked as if it arrived now. */
export async function getQueuePosition(auth: AuthContext, viewingId: string, now = Date.now()): Promise<QueuePosition> {
  const v = (await db('viewing_requests').where({ id: viewingId, client_id: auth.user.id }).first('id', 'status', 'session_id', 'requested_for')) as
    | { id: string; status: string; session_id: string | null; requested_for: Date }
    | undefined;
  if (!v) throw notFound('Viewing request not found.', { code: 'VIEWING_NOT_FOUND' });
  if (!v.session_id) return { status: v.status, sessionId: null, slotStart: null, position: null, ahead: null, priority: false };
  const session = await loadSession(db, v.session_id);
  const entries = await loadEntries(db, session.id);
  const mine = entries.find((e) => e.viewing_request_id === viewingId);
  if (!mine) return { status: v.status, sessionId: session.id, slotStart: v.requested_for, position: null, ahead: null, priority: false };
  const status = effectiveStatus(mine);
  const base = { status, sessionId: session.id, slotStart: v.requested_for };
  if (status !== 'waiting') return { ...base, position: null, ahead: null, priority: false };
  const item = toItem(mine, mine.arrived_at?.getTime() ?? now);
  const state = await computeQueue(db, session, entries, mine.arrived_at ? undefined : item);
  const index = state.order.findIndex((i) => i.id === mine.id);
  return { ...base, position: index + 1, ahead: index, priority: isPriority(item, state.opts.priorityEnabled, state.opts.graceMs) };
}

export interface QueueEntryView {
  id: string;
  kind: 'booking' | 'walk_in';
  status: EntryStatus;
  /** Booked hunter's display name, or the walk-in's label. */
  name: string;
  viewingId: string | null;
  spaceTypeName: string | null;
  slotStart: Date | null;
  arrivedAt: Date | null;
  calledAt: Date | null;
  finishedAt: Date | null;
  class: 'priority' | 'standard';
  position: number | null;
}

async function assertSessionMaintainer(auth: AuthContext, sessionId: string, conn: Conn = db) {
  const session = await loadSession(conn, sessionId);
  const access = await loadBuildingAccess(auth, session.building_id, conn);
  return { session, access };
}

const view = (e: EntryRow, state: QueueState, position: number | null): QueueEntryView => {
  const arrival = e.arrived_at?.getTime() ?? Date.now();
  return {
    id: e.id,
    kind: e.kind,
    status: effectiveStatus(e),
    name: e.walk_in_label ?? e.display_name ?? 'Hunter',
    viewingId: e.viewing_request_id,
    spaceTypeName: e.space_type_name,
    slotStart: e.slot_start,
    arrivedAt: e.arrived_at,
    calledAt: e.called_at,
    finishedAt: e.finished_at,
    class: isPriority(toItem(e, arrival), state.opts.priorityEnabled, state.opts.graceMs) ? 'priority' : 'standard',
    position,
  };
};

/** The maintainer's live queue: called, then waiting in call order, then bookings still expected, then finished. */
export async function getSessionQueue(auth: AuthContext, sessionId: string): Promise<{ session: SessionView; entries: QueueEntryView[] }> {
  const { session } = await assertSessionMaintainer(auth, sessionId);
  const state = await computeQueue(db, session);
  const pos = new Map(state.order.map((i, idx) => [i.id, idx + 1]));
  const rank = (e: EntryRow) => {
    const st = effectiveStatus(e);
    if (st === 'called') return 0;
    if (st === 'waiting') return e.arrived_at ? 1 : 2;
    return 3;
  };
  const sorted = [...state.entries]
    .filter((e) => effectiveStatus(e) !== 'cancelled' || e.kind === 'walk_in')
    .sort((a, b) => rank(a) - rank(b) || (pos.get(a.id) ?? 0) - (pos.get(b.id) ?? 0) || (a.slot_start?.getTime() ?? 0) - (b.slot_start?.getTime() ?? 0));
  return { session: toSession(session), entries: sorted.map((e) => view(e, state, pos.get(e.id) ?? null)) };
}

// ---- booking -----------------------------------------------------------------------------------

export interface BookingResult {
  viewingId: string;
  sessionId: string;
  status: 'accepted';
  slotStart: string;
  queue: QueuePosition;
}

/**
 * BR6: a hunter books one slot of a session for one space type. The booking is a normal `viewing_requests` row that is
 * accepted on creation (publishing the session was the maintainers' pre-approval), so vacancy checks, fully-let
 * cancellation and the list endpoint keep working. Capacity is checked under `FOR UPDATE` on the session row.
 */
export async function bookSlot(auth: AuthContext, sessionId: string, input: { spaceTypeId: string; slotStart: string }, now = Date.now()): Promise<BookingResult> {
  const sess = await loadSession(db, sessionId);
  await requireEntitlement(auth.user.id, 'viewing', { buildingId: sess.building_id }); // a lapsed pass never cancels a booking, only blocks a new one
  const slot = Date.parse(input.slotStart);
  const out = await withTx(async (trx) => {
    const ctx = await lockSpaceTypeContext(trx, input.spaceTypeId); // lock order: space type, then the session (design 9.3)
    if (ctx.buildingId !== sess.building_id) throw notFound('Space type not found in this building.', { code: 'SPACE_TYPE_NOT_FOUND' });
    assertOpenForContact(ctx, 'viewing request');
    if (await isMaintainerOf(trx, ctx.buildingId, auth.user.id)) {
      throw forbidden('You maintain this building, so you cannot book a viewing of it.', { code: 'OWN_BUILDING' });
    }
    const s = await loadSession(trx, sessionId, true);
    if (s.status !== 'open' || s.ends_at.getTime() <= now) throw sessionClosed();

    const offset = (slot - s.starts_at.getTime()) / 60_000;
    if (!Number.isInteger(offset) || offset < 0 || offset % s.slot_minutes !== 0 || slot + s.slot_minutes * 60_000 > s.ends_at.getTime()) {
      throw conflict('That is not a slot of this session.', { code: 'INVALID_SLOT' });
    }
    if (slot < now + BOOKING_CUTOFF_MIN * 60_000) throw conflict('Booking closes one hour before the slot.', { code: 'SLOT_CLOSED' });
    if (slot > now + BOOKING_MAX_DAYS_AHEAD * 86_400_000) throw conflict(`Slots open ${BOOKING_MAX_DAYS_AHEAD} days ahead.`, { code: 'SLOT_CLOSED' });

    const cfg = await readSettings(trx, QUEUE_SETTING_DEFAULTS);
    const ns = (await trx('viewing_queue_entries as e')
      .join('viewing_requests as v', 'v.id', 'e.viewing_request_id')
      .where('v.client_id', auth.user.id)
      .where('e.status', 'no_show')
      .whereRaw("e.finished_at > now() - interval '30 days'")
      .first(trx.raw('count(*)::int AS n'), trx.raw('max(e.finished_at) AS last'))) as { n: number; last: Date | null };
    if (ns.n >= cfg.viewing_noshow_limit && ns.last && ns.last.getTime() + cfg.viewing_noshow_block_days * 86_400_000 > now) {
      throw forbidden('Booking is suspended after repeated no-shows.', {
        code: 'BOOKING_SUSPENDED',
        data: { until: new Date(ns.last.getTime() + cfg.viewing_noshow_block_days * 86_400_000).toISOString() },
      });
    }
    if (await trx('viewing_requests').where({ session_id: sessionId, client_id: auth.user.id }).whereIn('status', ['requested', 'accepted', 'counter_proposed']).first('id')) {
      throw conflict('You already booked this session.', { code: 'ALREADY_BOOKED' });
    }
    const upcoming = (await trx('viewing_requests')
      .where({ client_id: auth.user.id, status: 'accepted' })
      .whereNotNull('session_id')
      .whereRaw('requested_for > now()')
      .count({ n: 'id' })
      .first()) as { n: string | number };
    if (Number(upcoming.n) >= cfg.viewing_max_upcoming) throw conflict('You have reached the limit of upcoming bookings.', { code: 'BOOKING_LIMIT' });
    const used = (await trx('viewing_requests').where({ session_id: sessionId, status: 'accepted', requested_for: input.slotStart }).count({ n: 'id' }).first()) as { n: string | number };
    if (Number(used.n) >= s.capacity_per_slot) throw conflict('That slot is full.', { code: 'SLOT_FULL' });

    let requestId: string;
    try {
      const [row] = (await trx('viewing_requests')
        .insert({
          space_type_id: input.spaceTypeId,
          client_id: auth.user.id,
          requested_for: input.slotStart,
          status: 'accepted',
          responded_by: s.created_by,
          responded_at: trx.fn.now(),
          session_id: sessionId,
        })
        .returning('id')) as Array<{ id: string }>;
      requestId = row!.id;
    } catch (err) {
      if ((err as { constraint?: string }).constraint === 'ux_vr_session_client') throw conflict('You already booked this session.', { code: 'ALREADY_BOOKED' });
      throw err;
    }
    await trx('viewing_queue_entries').insert({ session_id: sessionId, kind: 'booking', viewing_request_id: requestId, space_type_id: input.spaceTypeId, recorded_by: auth.user.id });
    await notifyBooking(trx, auth.user.id, {
      kind: 'booked',
      viewingId: requestId,
      sessionId,
      buildingId: ctx.buildingId,
      buildingName: ctx.buildingName,
      spaceTypeName: ctx.name,
      slotStart: input.slotStart,
    });
    return requestId;
  });
  return { viewingId: out, sessionId, status: 'accepted', slotStart: input.slotStart, queue: await getQueuePosition(auth, out, now) };
}

// ---- walk-ins and queue actions ----------------------------------------------------------------

export async function addWalkIn(auth: AuthContext, sessionId: string, input: { label: string; spaceTypeId: string | null }, now = Date.now()): Promise<QueueEntryView> {
  const { session } = await assertSessionMaintainer(auth, sessionId);
  const cfg = await readSettings(db, QUEUE_SETTING_DEFAULTS);
  return withTx(async (trx) => {
    const s = await loadSession(trx, sessionId, true);
    if (s.status !== 'open' || s.ends_at.getTime() + cfg.viewing_arrival_grace_min * 60_000 <= now) throw sessionClosed();
    if (input.spaceTypeId) {
      const ok = await trx('space_types').where({ id: input.spaceTypeId, building_id: session.building_id }).whereNull('removed_at').first('id');
      if (!ok) throw notFound('Space type not found in this building.', { code: 'SPACE_TYPE_NOT_FOUND' });
    }
    const [row] = (await trx('viewing_queue_entries')
      .insert({ session_id: sessionId, kind: 'walk_in', walk_in_label: input.label, space_type_id: input.spaceTypeId, arrived_at: new Date(now), recorded_by: auth.user.id })
      .returning('id')) as Array<{ id: string }>;
    const state = await computeQueue(trx, s);
    const e = state.entries.find((x) => x.id === row!.id)!;
    return view(e, state, state.order.findIndex((i) => i.id === e.id) + 1);
  });
}

export type QueueAction = 'arrive' | 'call' | 'complete' | 'no-show' | 'cancel';

const stateError = (status: string, action: string, why?: string) =>
  conflict(`This queue entry is ${status}, so it cannot be "${action}".`, { code: 'QUEUE_ENTRY_STATE', data: { status, action, ...(why ? { reason: why } : {}) } });

async function describeEntry(conn: Conn, session: SessionRow, entryId: string): Promise<QueueEntryView> {
  const state = await computeQueue(conn, session);
  const e = state.entries.find((x) => x.id === entryId)!;
  const idx = state.order.findIndex((i) => i.id === entryId);
  return view(e, state, idx >= 0 ? idx + 1 : null);
}

export async function queueEntryAction(auth: AuthContext, entryId: string, action: QueueAction, now = Date.now()): Promise<QueueEntryView> {
  const found = (await db('viewing_queue_entries').where({ id: entryId }).first('session_id')) as { session_id: string } | undefined;
  if (!found) throw notFound('Queue entry not found.', { code: 'QUEUE_ENTRY_NOT_FOUND' });
  const { access } = await assertSessionMaintainer(auth, found.session_id);
  return withTx(async (trx) => {
    const session = await loadSession(trx, found.session_id, true);
    const entry = (await loadEntries(trx, session.id)).find((e) => e.id === entryId);
    if (!entry) throw notFound('Queue entry not found.', { code: 'QUEUE_ENTRY_NOT_FOUND' });
    const status = effectiveStatus(entry);
    const bookingGone = entry.kind === 'booking' && entry.request_status !== 'accepted' && entry.status === 'waiting';
    const patch: Record<string, unknown> = {};
    if (action === 'arrive') {
      if (status !== 'waiting' || entry.arrived_at || entry.kind !== 'booking') throw stateError(status, action);
      if (session.status !== 'open') throw sessionClosed();
      patch.arrived_at = new Date(now);
    } else if (action === 'call') {
      if (status !== 'waiting') throw stateError(status, action);
      if (!entry.arrived_at) throw stateError(status, action, 'NOT_ARRIVED');
      patch.status = 'called';
      patch.called_at = new Date(now);
    } else if (action === 'complete') {
      if (status !== 'called') throw stateError(status, action);
      patch.status = 'viewed';
      patch.finished_at = new Date(now);
    } else if (action === 'no-show') {
      if (bookingGone || !['waiting', 'called'].includes(status)) throw stateError(status, action);
      patch.status = 'no_show';
      patch.finished_at = new Date(now);
    } else {
      if (status !== 'waiting') throw stateError(status, action);
      patch.status = 'cancelled';
      patch.finished_at = new Date(now);
    }
    await trx('viewing_queue_entries').where({ id: entryId }).update(patch);

    const info = entry.viewing_request_id ? await requestInfo(trx, entry.viewing_request_id) : null;
    if (info && action === 'no-show') {
      await notifyBooking(trx, info.client_id, { kind: 'no_show', viewingId: info.id, sessionId: session.id, buildingId: session.building_id, buildingName: info.building_name, spaceTypeName: info.space_type_name, slotStart: info.requested_for.toISOString() });
    }
    if (info && action === 'cancel') {
      await trx('viewing_requests').where({ id: info.id, status: 'accepted' }).update({ status: 'cancelled', cancelled_by: auth.user.id, cancelled_at: trx.fn.now(), cancel_reason: 'maintainer' });
      await notifyEach(trx, [info.client_id], EVENT_VIEWING, { viewingId: info.id, kind: 'cancelled', spaceTypeId: info.space_type_id, spaceTypeName: info.space_type_name, buildingId: session.building_id, buildingName: info.building_name, proposedFor: info.requested_for.toISOString() });
    }
    if (access.actsAsStaff) {
      await writeAudit(trx, { actorUserId: auth.user.id, actorType: 'staff', action: `viewing_queue.${action}`, objectType: 'viewing_queue_entry', objectId: entryId, buildingId: session.building_id });
    }
    return describeEntry(trx, session, entryId);
  });
}

async function requestInfo(trx: Conn, requestId: string) {
  return (await trx('viewing_requests as v')
    .join('space_types as st', 'st.id', 'v.space_type_id')
    .join('buildings as b', 'b.id', 'st.building_id')
    .where('v.id', requestId)
    .first('v.id', 'v.client_id', 'v.requested_for', 'v.space_type_id', 'st.name as space_type_name', 'b.name as building_name')) as {
    id: string;
    client_id: string;
    requested_for: Date;
    space_type_id: string;
    space_type_name: string;
    building_name: string;
  };
}

/** Calls whoever the order says is next (409 `QUEUE_EMPTY` when nobody has arrived). */
export async function callNext(auth: AuthContext, sessionId: string, now = Date.now()): Promise<QueueEntryView> {
  await assertSessionMaintainer(auth, sessionId);
  return withTx(async (trx) => {
    const session = await loadSession(trx, sessionId, true);
    const state = await computeQueue(trx, session);
    const next = state.order[0];
    if (!next) throw conflict('Nobody is waiting.', { code: 'QUEUE_EMPTY' });
    await trx('viewing_queue_entries').where({ id: next.id }).update({ status: 'called', called_at: new Date(now) });
    return describeEntry(trx, session, next.id);
  });
}

/** For the maintenance job and tests: who the maintainers of a building are. */
export const recipientsOf = maintainerRecipients;
