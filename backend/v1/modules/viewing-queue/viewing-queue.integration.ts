import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import db from '../../db/knex.js';
import { mailTestAddress } from '../../lib/mail-test-address.js';
import {
  call,
  makeArea,
  referenceData,
  register,
  seedBuilding,
  startApp,
  stopApp,
  type Account,
  type Body,
} from '../search/search-fixtures.js';
import { runViewingMaintenance } from './maintenance.js';

beforeAll(startApp);
afterAll(stopApp);

let tag = 0;
const email = (name: string) => mailTestAddress(`vq-${name}-${Date.now()}-${(tag += 1)}`);
let phoneSeq = 0;
const phone = () => `+2547${String((phoneSeq += 1)).padStart(3, '0')}${String(Date.now()).slice(-6)}`;
const HOUR = 3_600_000;
const MIN = 60_000;
const minuteFloor = (ms: number) => new Date(Math.floor(ms / MIN) * MIN);

const notifs = (userId: string, code: string, containing?: Record<string, unknown>) => {
  const q = db('notifications').where({ user_id: userId, event_code: code });
  if (containing) q.whereRaw('payload @> ?::jsonb', [JSON.stringify(containing)]);
  return q.orderBy('created_at') as Promise<Body[]>;
};

describe('viewing sessions and the walk-in queue (PostgreSQL integration)', () => {
  let landlord: Account;
  let agent: Account;
  let hunters: Account[];
  let outsider: Account;
  let admin: Account;
  let ref: Awaited<ReturnType<typeof referenceData>>;
  let areaId: string;

  beforeAll(async () => {
    landlord = await register(email('landlord'), 'landlord', phone());
    agent = await register(email('agent'), 'agent', phone());
    outsider = await register(email('outsider'), 'landlord', phone());
    hunters = [];
    for (let i = 0; i < 5; i += 1) hunters.push(await register(email(`h${i}`), 'client'));
    const login = await call('POST', '/auth/login', null, { email: 'admin@khunt.local', password: 'password' });
    admin = { id: login.body.data.user.id, token: login.body.data.tokens.accessToken };
    ref = await referenceData();
    areaId = await makeArea('Queue area');
  });

  const building = (status: 'published' | 'draft' = 'published', vacant = 3) =>
    seedBuilding({ areaId, listerId: landlord.id, maintainers: [agent.id], status, types: [{ categoryId: ref.categoryA, currencyId: ref.kes, vacant }] });

  /** A session starting `startInHours` from now on the minute. */
  const makeSession = async (buildingId: string, startInHours = 3, extra: Record<string, unknown> = {}) => {
    const start = minuteFloor(Date.now() + startInHours * HOUR);
    const res = await call('POST', `/buildings/${buildingId}/viewing-sessions`, landlord.token, {
      startsAt: start.toISOString(),
      endsAt: new Date(start.getTime() + 2 * HOUR).toISOString(),
      slotMinutes: 15,
      capacityPerSlot: 2,
      ...extra,
    });
    expect(res.status).toBe(201);
    return { id: res.body.data.id as string, start };
  };

  /** Moves a session and its bookings back in time, so "now" falls inside the slot (the API only books ahead). */
  const shiftBack = async (sessionId: string, ms: number) => {
    const secs = ms / 1000;
    await db.raw(`UPDATE viewing_sessions SET starts_at = starts_at - make_interval(secs => ?), ends_at = ends_at - make_interval(secs => ?) WHERE id = ?`, [secs, secs, sessionId]);
    await db.raw(`UPDATE viewing_requests SET requested_for = requested_for - make_interval(secs => ?) WHERE session_id = ?`, [secs, sessionId]);
  };

  const book = (account: Account | null, sessionId: string, spaceTypeId: string, slotStart: Date) =>
    call('POST', `/viewing-sessions/${sessionId}/bookings`, account?.token ?? null, { spaceTypeId, slotStart: slotStart.toISOString() });

  describe('sessions', () => {
    it('lets a maintainer create one, and refuses others, bad windows, overlaps and unpublished buildings', async () => {
      const b = await building();
      const start = minuteFloor(Date.now() + 5 * HOUR);
      const body = { startsAt: start.toISOString(), endsAt: new Date(start.getTime() + HOUR).toISOString() };
      const path = `/buildings/${b.id}/viewing-sessions`;
      expect((await call('POST', path, null, body)).status).toBe(401);
      expect((await call('POST', path, hunters[0]!.token, body)).status).toBe(403);
      expect((await call('POST', path, outsider.token, body)).status).toBe(403);
      const past = await call('POST', path, landlord.token, { startsAt: new Date(Date.now() - HOUR).toISOString(), endsAt: new Date(Date.now() + HOUR).toISOString() });
      expect(past.body.code).toBe('VIEWING_TIME_IN_PAST');
      expect((await call('POST', path, landlord.token, { ...body, endsAt: new Date(start.getTime() + 9 * HOUR).toISOString() })).status).toBe(400);
      expect((await call('POST', path, landlord.token, { ...body, capacityPerSlot: 11 })).status).toBe(400);
      const ok = await call('POST', path, agent.token, body);
      expect(ok.status).toBe(201);
      expect(ok.body.data).toMatchObject({ buildingId: b.id, slotMinutes: 15, capacityPerSlot: 2, status: 'open', priorityEnabled: false });
      const clash = await call('POST', path, landlord.token, { startsAt: new Date(start.getTime() + 30 * MIN).toISOString(), endsAt: new Date(start.getTime() + 2 * HOUR).toISOString() });
      expect(clash.body.code).toBe('SESSION_OVERLAP');
      const draft = await building('draft');
      expect((await call('POST', `/buildings/${draft.id}/viewing-sessions`, landlord.token, body)).body.code).toBe('BUILDING_UNAVAILABLE');
      expect((await call('POST', path, admin.token, { startsAt: new Date(start.getTime() + 3 * HOUR).toISOString(), endsAt: new Date(start.getTime() + 4 * HOUR).toISOString() })).status).toBe(201);
      expect(await db('audit_log').where({ actor_user_id: admin.id, action: 'viewing_session.create', building_id: b.id }).first()).toBeTruthy();
    });

    it('records the landlord\'s agreement to priority only for an agent or an Admin, and copies it to new sessions', async () => {
      const b = await building();
      const put = (a: Account, v: boolean) => call('PUT', `/buildings/${b.id}/viewing-settings`, a.token, { priorityForBookings: v });
      expect((await put(landlord, true)).body.code).toBe('PRIORITY_NOT_ALLOWED');
      expect((await put(hunters[0]!, true)).status).toBe(403);
      expect((await call('PUT', `/buildings/${b.id}/viewing-settings`, agent.token, { priorityForBookings: 'yes' })).status).toBe(400);
      const before = await makeSession(b.id, 20);
      expect((await put(agent, true)).status).toBe(200);
      expect(await db('audit_log').where({ actor_user_id: agent.id, action: 'building.viewing_priority', building_id: b.id }).first()).toBeTruthy();
      const after = await makeSession(b.id, 30);
      expect((await db('viewing_sessions').where({ id: before.id }).first()).priority_enabled).toBe(false);
      expect((await db('viewing_sessions').where({ id: after.id }).first()).priority_enabled).toBe(true);
      expect((await put(admin, false)).status).toBe(200);
    });

    it('edits only before the start and never below existing bookings', async () => {
      const b = await building();
      const s = await makeSession(b.id);
      const slot = s.start;
      expect((await book(hunters[0]!, s.id, b.typeIds[0]!, slot)).status).toBe(201);
      expect((await book(hunters[1]!, s.id, b.typeIds[0]!, slot)).status).toBe(201);
      expect((await call('PATCH', `/viewing-sessions/${s.id}`, landlord.token, { capacityPerSlot: 1 })).body.code).toBe('CAPACITY_BELOW_BOOKINGS');
      expect((await call('PATCH', `/viewing-sessions/${s.id}`, landlord.token, { capacityPerSlot: 4 })).status).toBe(200);
      expect((await call('PATCH', `/viewing-sessions/${s.id}`, landlord.token, { endsAt: new Date(slot.getTime() + 5 * MIN).toISOString() })).status).toBe(409);
      expect((await call('PATCH', `/viewing-sessions/${s.id}`, landlord.token, { endsAt: new Date(slot.getTime() + HOUR).toISOString() })).status).toBe(200);
      expect((await call('PATCH', `/viewing-sessions/${s.id}`, hunters[0]!.token, { capacityPerSlot: 4 })).status).toBe(403);
      await shiftBack(s.id, 4 * HOUR);
      expect((await call('PATCH', `/viewing-sessions/${s.id}`, landlord.token, { capacityPerSlot: 5 })).body.code).toBe('SESSION_STARTED');
    });

    it('cancelling cancels every booking, frees the queue and tells each hunter once (N-53)', async () => {
      const b = await building();
      const s = await makeSession(b.id);
      const v = (await book(hunters[0]!, s.id, b.typeIds[0]!, s.start)).body.data.viewingId as string;
      expect((await call('POST', `/viewing-sessions/${s.id}/cancel`, hunters[0]!.token)).status).toBe(403);
      const res = await call('POST', `/viewing-sessions/${s.id}/cancel`, landlord.token, { reason: 'Rain' });
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ status: 'cancelled', cancelledBookings: 1 });
      expect(await db('viewing_requests').where({ id: v }).first()).toMatchObject({ status: 'cancelled', cancel_reason: 'maintainer' });
      expect((await notifs(hunters[0]!.id, 'N-53', { kind: 'session_cancelled', viewingId: v }))).toHaveLength(1);
      expect((await call('POST', `/viewing-sessions/${s.id}/cancel`, landlord.token)).body.code).toBe('SESSION_CLOSED');
      expect((await book(hunters[1]!, s.id, b.typeIds[0]!, s.start)).body.code).toBe('SESSION_CLOSED');
    });
  });

  describe('booking', () => {
    it('lists slots with the places left, books, tells the hunter and returns a queue position', async () => {
      const b = await building();
      const s = await makeSession(b.id);
      const slots = await call('GET', `/viewing-sessions/${s.id}/slots`, hunters[0]!.token);
      expect(slots.status).toBe(200);
      expect(slots.body.data).toHaveLength(8);
      expect(slots.body.data[0]).toEqual({ startsAt: s.start.toISOString(), remaining: 2 });
      const res = await book(hunters[0]!, s.id, b.typeIds[0]!, s.start);
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({ sessionId: s.id, status: 'accepted', queue: { status: 'waiting', ahead: 0, position: 1 } });
      const row = await db('viewing_requests').where({ id: res.body.data.viewingId }).first();
      expect(row).toMatchObject({ status: 'accepted', session_id: s.id, client_id: hunters[0]!.id, responded_by: landlord.id });
      expect(await notifs(hunters[0]!.id, 'N-53', { kind: 'booked', viewingId: res.body.data.viewingId })).toHaveLength(1);
      expect((await call('GET', `/viewing-sessions/${s.id}/slots`, hunters[1]!.token)).body.data[0].remaining).toBe(1);
      const list = await call('GET', '/viewings?as=client', hunters[0]!.token);
      expect(list.body.data.items[0]).toMatchObject({ status: 'accepted', sessionId: s.id });
    });

    it('refuses a Guest, the maintainers, a wrong space type, a bad slot, a double booking and a closed cutoff', async () => {
      const b = await building();
      const other = await building();
      const s = await makeSession(b.id);
      expect((await book(null, s.id, b.typeIds[0]!, s.start)).status).toBe(401);
      expect((await book(landlord, s.id, b.typeIds[0]!, s.start)).body.code).toBe('OWN_BUILDING');
      expect((await book(hunters[0]!, s.id, other.typeIds[0]!, s.start)).body.code).toBe('SPACE_TYPE_NOT_FOUND');
      expect((await book(hunters[0]!, s.id, b.typeIds[0]!, new Date(s.start.getTime() + 7 * MIN))).body.code).toBe('INVALID_SLOT');
      expect((await book(hunters[0]!, s.id, b.typeIds[0]!, new Date(s.start.getTime() + 2 * HOUR))).body.code).toBe('INVALID_SLOT');
      expect((await book(hunters[0]!, s.id, b.typeIds[0]!, s.start)).status).toBe(201);
      expect((await book(hunters[0]!, s.id, b.typeIds[0]!, new Date(s.start.getTime() + 15 * MIN))).body.code).toBe('ALREADY_BOOKED');
      const soon = await makeSession(b.id, 10);
      await db('viewing_sessions').where({ id: soon.id }).update({ starts_at: new Date(Date.now() + 30 * MIN), ends_at: new Date(Date.now() + 90 * MIN) });
      expect((await book(hunters[1]!, soon.id, b.typeIds[0]!, new Date(Date.now() + 30 * MIN))).status).toBe(409);
      const fully = await building('published', 0);
      const fs = await makeSession(fully.id);
      expect((await book(hunters[1]!, fs.id, fully.typeIds[0]!, fs.start)).body.code).toBe('SPACE_TYPE_FULLY_LET');
    });

    it('gives the last place to exactly one of two hunters racing for it', async () => {
      const b = await building();
      const s = await makeSession(b.id, 3, { capacityPerSlot: 1 });
      const results = await Promise.all(hunters.slice(0, 4).map((h) => book(h, s.id, b.typeIds[0]!, s.start)));
      expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
      expect(results.filter((r) => r.status === 409).every((r) => r.body.code === 'SLOT_FULL')).toBe(true);
      expect(await db('viewing_requests').where({ session_id: s.id, status: 'accepted' })).toHaveLength(1);
    });

    it('limits upcoming bookings to 3', async () => {
      const b = await building();
      const sessions = [];
      for (let i = 0; i < 4; i += 1) sessions.push(await makeSession(b.id, 3 + i * 3));
      const h = hunters[4]!;
      for (let i = 0; i < 3; i += 1) expect((await book(h, sessions[i]!.id, b.typeIds[0]!, sessions[i]!.start)).status).toBe(201);
      expect((await book(h, sessions[3]!.id, b.typeIds[0]!, sessions[3]!.start)).body.code).toBe('BOOKING_LIMIT');
    });

    it('suspends booking after 3 no-shows in 30 days', async () => {
      const h = await register(email('noshow'), 'client');
      const b = await building();
      const s = await makeSession(b.id);
      for (let i = 0; i < 3; i += 1) {
        const old = await makeSession(b.id, 50 + i * 3);
        const v = (await book(h, old.id, b.typeIds[0]!, old.start)).body.data.viewingId as string;
        await db('viewing_queue_entries').where({ viewing_request_id: v }).update({ status: 'no_show', finished_at: db.fn.now() });
        await db('viewing_requests').where({ id: v }).update({ status: 'cancelled', cancelled_at: db.fn.now(), cancel_reason: 'client' });
      }
      const res = await book(h, s.id, b.typeIds[0]!, s.start);
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('BOOKING_SUSPENDED');
    });

    it('treats a booking as an accepted viewing: only cancel works, fully let cancels it, the slot is freed', async () => {
      const b = await building();
      const s = await makeSession(b.id, 3, { capacityPerSlot: 1 });
      const v = (await book(hunters[0]!, s.id, b.typeIds[0]!, s.start)).body.data.viewingId as string;
      for (const action of ['accept', 'decline', 'accept-counter', 'decline-counter']) {
        const who = action.endsWith('counter') ? hunters[0]! : landlord;
        expect((await call('POST', `/viewings/${v}/${action}`, who.token)).body.code).toBe('SESSION_BOOKING');
      }
      expect((await call('POST', `/viewings/${v}/counter`, landlord.token, { proposedFor: new Date(Date.now() + 60 * HOUR).toISOString() })).body.code).toBe('SESSION_BOOKING');
      expect((await call('POST', `/viewings/${v}/cancel`, hunters[0]!.token)).status).toBe(200);
      expect((await db('viewing_queue_entries').where({ viewing_request_id: v }).first()).status).toBe('cancelled');
      expect((await book(hunters[1]!, s.id, b.typeIds[0]!, s.start)).status).toBe(201); // freed
      const v2 = (await db('viewing_requests').where({ session_id: s.id, client_id: hunters[1]!.id }).first()).id as string;
      expect((await call('POST', `/space-types/${b.typeIds[0]}/fully-let`, landlord.token)).status).toBe(200);
      expect((await db('viewing_requests').where({ id: v2 }).first()).status).toBe('cancelled');
      const position = await call('GET', `/viewings/${v2}/queue-position`, hunters[1]!.token);
      expect(position.body.data).toMatchObject({ status: 'cancelled', position: null });
    });
  });

  describe('the queue', () => {
    it('serves priority bookings before earlier walk-ins, and keeps hunters to position and number ahead', async () => {
      const b = await building();
      await call('PUT', `/buildings/${b.id}/viewing-settings`, agent.token, { priorityForBookings: true });
      const s = await makeSession(b.id);
      const bookingA = (await book(hunters[0]!, s.id, b.typeIds[0]!, s.start)).body.data.viewingId as string;
      const bookingB = (await book(hunters[1]!, s.id, b.typeIds[0]!, s.start)).body.data.viewingId as string;
      await shiftBack(s.id, 3 * HOUR); // the slot is now
      const walk = await call('POST', `/viewing-sessions/${s.id}/walk-ins`, landlord.token, { label: 'Wanjiru', spaceTypeId: b.typeIds[0] });
      expect(walk.status).toBe(201);
      expect(walk.body.data).toMatchObject({ kind: 'walk_in', name: 'Wanjiru', status: 'waiting', position: 1, class: 'standard' });
      expect((await call('POST', `/viewing-sessions/${s.id}/walk-ins`, landlord.token, { label: '0722123456' })).status).toBe(400);
      expect((await call('POST', `/viewing-sessions/${s.id}/walk-ins`, hunters[0]!.token, { label: 'X' })).status).toBe(403);

      // Not arrived yet: a booking is shown a place as if it arrived now, ahead of the walk-in.
      expect((await call('GET', `/viewings/${bookingA}/queue-position`, hunters[0]!.token)).body.data).toMatchObject({ status: 'waiting', position: 1, ahead: 0, priority: true });
      const entries = (await db('viewing_queue_entries').where({ session_id: s.id }).orderBy('created_at')) as Body[];
      const entryA = entries.find((e) => e.viewing_request_id === bookingA)!;
      const entryB = entries.find((e) => e.viewing_request_id === bookingB)!;
      expect((await call('POST', `/viewing-queue-entries/${entryA.id}/call`, landlord.token)).body.code).toBe('QUEUE_ENTRY_STATE'); // not arrived
      expect((await call('POST', `/viewing-queue-entries/${entryA.id}/arrive`, landlord.token)).status).toBe(200);
      expect((await call('POST', `/viewing-queue-entries/${entryB.id}/arrive`, agent.token)).status).toBe(200);
      expect((await call('POST', `/viewing-queue-entries/${entryB.id}/arrive`, agent.token)).body.code).toBe('QUEUE_ENTRY_STATE');

      const mine = await call('GET', `/viewings/${bookingB}/queue-position`, hunters[1]!.token);
      expect(mine.body.data).toMatchObject({ position: 2, ahead: 1, priority: true });
      expect(JSON.stringify(mine.body)).not.toContain('Wanjiru');
      expect((await call('GET', `/viewings/${bookingB}/queue-position`, hunters[0]!.token)).status).toBe(404);

      const queue = await call('GET', `/viewing-sessions/${s.id}/queue`, landlord.token);
      expect(queue.status).toBe(200);
      expect(queue.body.data.entries.map((e: Body) => e.name)).toEqual([hunters[0]!.id, hunters[1]!.id, 'Wanjiru'].map((x) => (x === 'Wanjiru' ? x : expect.any(String))));
      expect((await call('GET', `/viewing-sessions/${s.id}/queue`, hunters[0]!.token)).status).toBe(403);

      const first = await call('POST', `/viewing-sessions/${s.id}/call-next`, landlord.token);
      expect(first.body.data).toMatchObject({ id: entryA.id, status: 'called' });
      expect((await call('POST', `/viewing-queue-entries/${entryA.id}/complete`, landlord.token)).body.data.status).toBe('viewed');
      expect((await call('POST', `/viewing-sessions/${s.id}/call-next`, landlord.token)).body.data.id).toBe(entryB.id);
      expect((await call('POST', `/viewing-queue-entries/${entryB.id}/no-show`, landlord.token)).body.data.status).toBe('no_show');
      expect(await notifs(hunters[1]!.id, 'N-53', { kind: 'no_show' })).toHaveLength(1);
      expect((await call('POST', `/viewing-sessions/${s.id}/call-next`, landlord.token)).body.data).toMatchObject({ name: 'Wanjiru', status: 'called' });
      expect((await call('POST', `/viewing-sessions/${s.id}/call-next`, landlord.token)).body.code).toBe('QUEUE_EMPTY');
    });

    it('without priority the order is by arrival, and a maintainer can cancel an entry', async () => {
      const b = await building();
      const s = await makeSession(b.id);
      const v = (await book(hunters[2]!, s.id, b.typeIds[0]!, s.start)).body.data.viewingId as string;
      await shiftBack(s.id, 3 * HOUR);
      await call('POST', `/viewing-sessions/${s.id}/walk-ins`, landlord.token, { label: 'Hunter 1' });
      const entry = (await db('viewing_queue_entries').where({ viewing_request_id: v }).first()) as Body;
      await call('POST', `/viewing-queue-entries/${entry.id}/arrive`, landlord.token);
      expect((await call('GET', `/viewings/${v}/queue-position`, hunters[2]!.token)).body.data).toMatchObject({ position: 2, ahead: 1, priority: false });
      expect((await call('POST', `/viewing-queue-entries/${entry.id}/cancel`, landlord.token)).body.data.status).toBe('cancelled');
      expect((await db('viewing_requests').where({ id: v }).first()).status).toBe('cancelled');
      expect(await notifs(hunters[2]!.id, 'N-07', { viewingId: v, kind: 'cancelled' })).toHaveLength(1);
      expect((await call('POST', `/viewing-queue-entries/${entry.id}/cancel`, landlord.token)).body.code).toBe('QUEUE_ENTRY_STATE');
      expect((await call('POST', '/viewing-queue-entries/019363c8-1234-7000-8000-00000000ffff/call', landlord.token)).status).toBe(404);
    });
  });

  describe('viewing-maintenance job', () => {
    it('sends one reminder 3 h before and marks a booking nobody showed up for as a no-show, repeatably', async () => {
      const b = await building();
      const s = await makeSession(b.id);
      const v = (await book(hunters[3]!, s.id, b.typeIds[0]!, s.start)).body.data.viewingId as string;
      await runViewingMaintenance({ now: new Date(s.start.getTime() - 5 * HOUR) });
      expect(await notifs(hunters[3]!.id, 'N-53', { kind: 'reminder', viewingId: v })).toHaveLength(0);
      const at = new Date(s.start.getTime() - 2 * HOUR);
      expect((await runViewingMaintenance({ now: at })).reminders).toBeGreaterThanOrEqual(1);
      expect((await runViewingMaintenance({ now: at })).reminders).toBe(0);
      expect(await notifs(hunters[3]!.id, 'N-53', { kind: 'reminder', viewingId: v })).toHaveLength(1);

      const late = new Date(s.start.getTime() + 15 * MIN + 15 * MIN + MIN);
      expect((await runViewingMaintenance({ now: late })).noShows).toBeGreaterThanOrEqual(1);
      expect((await runViewingMaintenance({ now: late })).noShows).toBe(0);
      expect((await db('viewing_queue_entries').where({ viewing_request_id: v }).first()).status).toBe('no_show');
      expect(await notifs(hunters[3]!.id, 'N-53', { kind: 'no_show', viewingId: v })).toHaveLength(1);
    });
  });

  describe('pass gate (off, free and pass modes)', () => {
    const MODES = ['off', 'free', 'pass'] as const;
    const grantPass = (userId: string) =>
      db('passes').insert({ user_id: userId, source: 'admin_grant', granted_by: admin.id, starts_at: db.raw("now() - interval '1 day'"), expires_at: db.raw("now() + interval '13 days'") });

    it.each(MODES)('bookings and slots in %s mode', async (mode) => {
      const previous = process.env.PASS_REQUIRED;
      try {
        process.env.PASS_REQUIRED = mode === 'off' ? '' : '1';
        const h = await register(email(`gate-${mode}`), 'client');
        if (mode === 'pass') await grantPass(h.id);
        const b = await building();
        const s = await makeSession(b.id);
        const slots = await call('GET', `/viewing-sessions/${s.id}/slots`, h.token);
        const res = await book(h, s.id, b.typeIds[0]!, s.start);
        if (mode === 'free') {
          expect(slots.status).toBe(403);
          expect(res.status).toBe(403);
          expect(res.body.code).toBe('PASS_REQUIRED');
          expect(await db('viewing_requests').where({ client_id: h.id }).first()).toBeUndefined();
          // the building's own maintainers are never gated, and a Guest is told to log in
          expect((await call('GET', `/buildings/${b.id}/viewing-sessions`, agent.token)).status).toBe(200);
          expect((await call('GET', `/buildings/${b.id}/viewing-sessions`, h.token)).status).toBe(403);
        } else {
          expect(slots.status).toBe(200);
          expect(res.status).toBe(201);
          // a pass that lapses after booking does not cancel the booking
          if (mode === 'pass') {
            await db('passes').where({ user_id: h.id }).update({ expires_at: db.raw("now() - interval '1 hour'"), starts_at: db.raw("now() - interval '2 days'") });
            expect((await db('viewing_requests').where({ id: res.body.data.viewingId }).first()).status).toBe('accepted');
            expect((await call('GET', `/viewings/${res.body.data.viewingId}/queue-position`, h.token)).status).toBe(200);
          }
        }
      } finally {
        if (previous === undefined) delete process.env.PASS_REQUIRED;
        else process.env.PASS_REQUIRED = previous;
      }
    });
  });
});
