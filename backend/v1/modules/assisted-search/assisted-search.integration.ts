import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import db from '../../db/knex.js';
import { mailTestAddress } from '../../lib/mail-test-address.js';
import { setPaymentsPort } from '../payments/port.js';
import { call, makeArea, referenceData, register, seedBuilding, startApp, stopApp, type Account, type Body } from '../search/search-fixtures.js';
import { runHousekeeping } from './housekeeping.js';
import { assistedSearchPrivacyHook } from './privacy.js';
import { createFakePayments } from './test-fakes.js';

const fake = createFakePayments();
const previousFlag = process.env.ASSISTED_SEARCH_ENABLED;

beforeAll(async () => {
  await startApp();
  fake.install();
});
afterAll(async () => {
  setPaymentsPort(null);
  if (previousFlag === undefined) delete process.env.ASSISTED_SEARCH_ENABLED;
  else process.env.ASSISTED_SEARCH_ENABLED = previousFlag;
  await stopApp();
});

let tag = 0;
const email = (name: string) => mailTestAddress(`as-${name}-${Date.now()}-${(tag += 1)}`);
let phoneSeq = 0;
const phone = () => `+2547${String((phoneSeq += 1)).padStart(3, '0')}${String(Date.now()).slice(-6)}`;
const daysAhead = (n: number) => new Date(Date.now() + n * 86_400_000 + 3 * 3_600_000).toISOString().slice(0, 10);
const hoursAhead = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();

const notifs = (userId: string, code: string, containing?: Record<string, unknown>) => {
  const q = db('notifications').where({ user_id: userId, event_code: code });
  if (containing) q.whereRaw('payload @> ?::jsonb', [JSON.stringify(containing)]);
  return q.orderBy('created_at').orderBy('id') as Promise<Body[]>;
};
const searchRow = (id: string) => db('assisted_searches').where({ id }).first() as Promise<Body>;
const ledger = (userId: string) => db('earning_entries').where({ user_id: userId }).orderBy('created_at') as Promise<Body[]>;

describe('assisted search (PostgreSQL integration, in-memory payments port)', () => {
  let admin: Account;
  let landlord: Account;
  let agent: Account; // roomy capacity
  let agent2: Account;
  let tiny: Account; // max_open 1
  let ref: Awaited<ReturnType<typeof referenceData>>;
  let areaId: string;

  const adminCall = (method: string, path: string, body?: unknown) => call(method, path, admin.token, body);
  const enable = (a: Account, maxOpen = 50, weeklyMinutesCap = 6000, isActive = true) =>
    adminCall('PUT', `/admin/assisted-agents/${a.id}`, { isActive, maxOpen, weeklyMinutesCap });

  beforeAll(async () => {
    process.env.ASSISTED_SEARCH_ENABLED = '1';
    const login = await call('POST', '/auth/login', null, { email: 'admin@khunt.local', password: 'password' });
    expect(login.status).toBe(200);
    admin = { id: login.body.data.user.id, token: login.body.data.tokens.accessToken };
    landlord = await register(email('landlord'), 'landlord', phone());
    agent = await register(email('agent'), 'agent', phone());
    agent2 = await register(email('agent2'), 'agent', phone());
    tiny = await register(email('tiny'), 'agent', phone());
    ref = await referenceData();
    areaId = await makeArea('Assisted area');
    expect((await enable(agent)).status).toBe(200);
    expect((await enable(agent2)).status).toBe(200);
    expect((await enable(tiny, 1)).status).toBe(200);
  });

  const hunter = async () => register(email('hunter'), 'client');
  const draft = async (h: Account, extra: Record<string, unknown> = {}) => {
    const res = await call('POST', '/assisted-searches', h.token, { areaId, budgetKes: 30000, spaceCategoryId: ref.categoryA, moveInDate: daysAhead(10), notes: 'Near a school', ...extra });
    expect(res.status).toBe(201);
    return res.body.data.id as string;
  };
  const terms = async (h: Account) => (await call('GET', '/assisted-searches/terms', h.token)).body.data;
  const startPay = async (h: Account, id: string) => {
    const t = await terms(h);
    return call('POST', `/assisted-searches/${id}/accept-and-pay`, h.token, { termsId: t.id, acceptRefundTerms: true, msisdn: '0712345678' });
  };
  /** A search that is paid (charge settled through the fake callback). */
  const paid = async (h?: Account) => {
    const who = h ?? (await hunter());
    const id = await draft(who);
    const res = await startPay(who, id);
    expect(res.status).toBe(202);
    expect(await fake.succeed(res.body.data.chargeId)).toBe(true);
    return { h: who, id, chargeId: res.body.data.chargeId as string };
  };
  const assign = (id: string, a: Account, extra: Record<string, unknown> = {}) => adminCall('POST', `/admin/assisted-searches/${id}/assign`, { agentId: a.id, ...extra });
  const assigned = async (a: Account = agent) => {
    const p = await paid();
    expect((await assign(p.id, a)).status).toBe(200);
    return p;
  };
  const working = async (a: Account = agent) => {
    const p = await assigned(a);
    expect((await call('POST', `/agent/assisted-searches/${p.id}/start`, a.token)).status).toBe(200);
    return p;
  };
  const mine = (a: Account, id: string, path: string, body?: unknown, method = 'POST') => call(method, `/agent/assisted-searches/${id}${path}`, a.token, body);
  const logTime = (a: Account, id: string) => mine(a, id, '/time', { minutes: 45, workedOn: daysAhead(0) });

  // ---- the switch ------------------------------------------------------------------------------------

  it('answers 404 FEATURE_DISABLED on every assisted-search prefix while the switch is off, and leaves other routes alone', async () => {
    delete process.env.ASSISTED_SEARCH_ENABLED;
    try {
      const h = await hunter();
      for (const [token, path] of [[h.token, '/assisted-searches/terms'], [h.token, '/assisted-searches'], [agent.token, '/agent/assisted-searches'], [agent.token, '/agent/assisted-capacity'], [admin.token, '/admin/assisted-searches'], [admin.token, '/admin/assisted-agents'], [admin.token, '/admin/assisted-search-terms']] as const) {
        const res = await call('GET', path, token);
        expect([path, res.status, res.body.code]).toEqual([path, 404, 'FEATURE_DISABLED']);
      }
      expect((await call('GET', '/me/earnings', agent.token)).status).toBe(200); // not gated
      expect((await call('GET', '/agent/visits/due', agent.token)).status).toBe(200); // not gated
    } finally {
      process.env.ASSISTED_SEARCH_ENABLED = '1';
    }
  });

  // ---- intake, terms and the agreement ----------------------------------------------------------------

  describe('draft, terms and the agreement (D2, D3)', () => {
    it('creates one open search per hunter and lets the draft be edited until the terms are accepted', async () => {
      const h = await hunter();
      expect((await call('POST', '/assisted-searches', h.token, { areaId, budgetKes: 5 })).status).toBe(400);
      expect((await call('POST', '/assisted-searches', null, {})).status).toBe(401);
      const id = await draft(h);
      const again = await call('POST', '/assisted-searches', h.token, { areaId, budgetKes: 30000, spaceCategoryId: ref.categoryA, moveInDate: daysAhead(5) });
      expect(again.status).toBe(409);
      expect(again.body.code).toBe('ASSISTED_OPEN_SEARCH_EXISTS');
      const patched = await call('PATCH', `/assisted-searches/${id}`, h.token, { budgetKes: 45000 });
      expect(patched.status).toBe(200);
      expect(patched.body.data.requirements.budgetKes).toBe(45000);
      expect((await startPay(h, id)).status).toBe(202);
      const locked = await call('PATCH', `/assisted-searches/${id}`, h.token, { budgetKes: 99000 });
      expect([locked.status, locked.body.code]).toEqual([409, 'ASSISTED_NOT_EDITABLE']);
    });

    it('needs the refund terms accepted, the current terms version, and a Kenyan number', async () => {
      const h = await hunter();
      const id = await draft(h);
      const t = await terms(h);
      const body = { termsId: t.id, acceptRefundTerms: true, msisdn: '0712345678' };
      const calls = fake.createCalls;
      expect((await call('POST', `/assisted-searches/${id}/accept-and-pay`, h.token, { ...body, acceptRefundTerms: false })).body.code).toBe('TERMS_NOT_ACCEPTED');
      expect((await call('POST', `/assisted-searches/${id}/accept-and-pay`, h.token, { ...body, msisdn: '12345' })).status).toBe(400);
      const stale = await call('POST', `/assisted-searches/${id}/accept-and-pay`, h.token, { ...body, termsId: '00000000-0000-4000-8000-000000000000' });
      expect([stale.status, stale.body.code]).toEqual([409, 'TERMS_OUTDATED']);
      expect(fake.createCalls).toBe(calls); // nothing was charged
      expect((await searchRow(id)).status).toBe('draft');
      expect(await db('assisted_search_agreements').where({ search_id: id }).first()).toBeUndefined();
    });

    it('writes the agreement with the charge, freezes it, and refuses a hand-written change', async () => {
      const h = await hunter();
      const id = await draft(h, { notes: 'Agreed notes' });
      const res = await startPay(h, id);
      expect(res.status).toBe(202);
      expect(res.body.data).toMatchObject({ status: 'awaiting_payment', chargeStatus: 'pending' });
      const agreement = await db('assisted_search_agreements').where({ search_id: id }).first();
      expect(agreement).toMatchObject({ price_kes: 1500, refund_kes: 1000, retained_kes: 500, max_viewings: 3, window_days: 7, notes: 'Agreed notes', client_id: h.id });
      expect(fake.charges.get(res.body.data.chargeId)).toMatchObject({ amountKes: 1500, referenceId: id, purpose: 'assisted_search' });
      await expect(Promise.resolve(db('assisted_search_agreements').where({ id: agreement.id }).update({ price_kes: 1 }))).rejects.toThrow(/append-only/);
      await expect(Promise.resolve(db('assisted_searches').where({ id }).update({ budget_kes: 1234 }))).rejects.toThrow(/cannot change after acceptance/);
      await expect(Promise.resolve(db.raw(`UPDATE assisted_searches SET status = 'completed' WHERE id = ?`, [id]))).rejects.toThrow(/cannot go from/);
      const detail = (await call('GET', `/assisted-searches/${id}`, h.token)).body.data;
      expect(detail).toMatchObject({ status: 'awaiting_payment', chargeStatus: 'pending', agreement: { priceKes: 1500, retainedKes: 500 } });
    });

    it('allows a retry only after the earlier prompt failed or expired, with a new charge', async () => {
      const h = await hunter();
      const id = await draft(h);
      const first = (await startPay(h, id)).body.data.chargeId as string;
      const busy = await startPay(h, id);
      expect([busy.status, busy.body.code]).toEqual([409, 'PAYMENT_IN_PROGRESS']);
      await fake.fail(first);
      const second = await startPay(h, id);
      expect(second.status).toBe(202);
      expect(second.body.data.chargeId).not.toBe(first);
      await fake.expire(second.body.data.chargeId);
      const third = await startPay(h, id);
      expect(third.status).toBe(202);
      expect(await db('assisted_search_charges').where({ search_id: id }).count({ n: 'id' }).first()).toMatchObject({ n: '3' });
      expect(await db('assisted_search_agreements').where({ search_id: id }).count({ n: 'id' }).first()).toMatchObject({ n: '1' });
    });

    it('keeps the search a draft when the provider is down (503 and no charge row)', async () => {
      const h = await hunter();
      const id = await draft(h);
      fake.failNextCreate = true;
      const res = await startPay(h, id);
      expect(res.status).toBeGreaterThanOrEqual(500);
      expect((await searchRow(id)).status).toBe('draft');
      expect(await db('assisted_search_agreements').where({ search_id: id }).first()).toBeUndefined();
      expect((await startPay(h, id)).status).toBe(202); // and works once it is back
    });

    it('refuses before any charge when every agent is full or switched off', async () => {
      const h = await hunter();
      const id = await draft(h);
      await db('assisted_agents').update({ is_active: false });
      const calls = fake.createCalls;
      const res = await startPay(h, id);
      expect([res.status, res.body.code]).toEqual([409, 'ASSISTED_AT_CAPACITY']);
      expect(fake.createCalls).toBe(calls);
      await db('assisted_agents').update({ is_active: true });
      expect((await startPay(h, id)).status).toBe(202);
    });
  });

  // ---- settling the charge ---------------------------------------------------------------------------

  describe('payment handler', () => {
    it('applies a success exactly once and tells the hunter and the Admins', async () => {
      const h = await hunter();
      const id = await draft(h);
      const chargeId = (await startPay(h, id)).body.data.chargeId as string;
      expect(await fake.succeed(chargeId)).toBe(true);
      expect(await fake.succeed(chargeId)).toBe(false); // a repeated callback is a no-op
      await fake.succeed(chargeId, { force: true }); // even if the handler were called again
      const row = await searchRow(id);
      expect(row.status).toBe('paid');
      expect(row.paid_at).not.toBeNull();
      expect(await db('assisted_search_charges').where({ charge_id: chargeId }).first()).toMatchObject({ search_id: id });
      expect((await db('assisted_search_charges').where({ charge_id: chargeId }).first()).applied_at).not.toBeNull();
      expect(await notifs(h.id, 'N-30', { kind: 'paid', searchId: id })).toHaveLength(1);
      expect(await notifs(admin.id, 'N-36', { kind: 'paid_unassigned', searchId: id })).toHaveLength(1);
      expect((await call('GET', `/assisted-searches/${id}`, h.token)).body.data.chargeStatus).toBe('succeeded');
    });

    it('treats a late or second payment as an orphan: no state change, applied_at null, Admin alerted once', async () => {
      const h = await hunter();
      const id = await draft(h);
      const first = (await startPay(h, id)).body.data.chargeId as string;
      await fake.fail(first);
      const second = (await startPay(h, id)).body.data.chargeId as string;
      expect(await fake.succeed(second)).toBe(true);
      expect((await searchRow(id)).status).toBe('paid');
      await fake.succeed(first, { force: true }); // the failed prompt turns out to have been paid
      await fake.succeed(first, { force: true });
      const orphan = await db('assisted_search_charges').where({ charge_id: first }).first();
      expect(orphan.applied_at).toBeNull();
      expect((await searchRow(id)).status).toBe('paid');
      expect(await notifs(admin.id, 'N-36', { kind: 'orphan_payment', chargeId: first })).toHaveLength(1);
      const orphans = (await adminCall('GET', '/admin/assisted-searches/orphan-payments')).body.data;
      expect(orphans.map((o: Body) => o.chargeId)).toContain(first);
    });

    it('treats a payment for a cancelled search as an orphan', async () => {
      const h = await hunter();
      const id = await draft(h);
      const chargeId = (await startPay(h, id)).body.data.chargeId as string;
      await fake.expire(chargeId);
      expect((await call('POST', `/assisted-searches/${id}/cancel`, h.token, { reason: 'changed my mind' })).status).toBe(200);
      await fake.succeed(chargeId, { force: true });
      expect((await searchRow(id)).status).toBe('cancelled');
      expect((await db('assisted_search_charges').where({ charge_id: chargeId }).first()).applied_at).toBeNull();
      expect(await notifs(admin.id, 'N-36', { kind: 'orphan_payment', searchId: id })).toHaveLength(1);
    });
  });

  // ---- assignment and capacity -----------------------------------------------------------------------

  describe('assign and capacity (D10)', () => {
    it('assigns a paid search, sets the 7-day window from the assignment and tells both people', async () => {
      const p = await paid();
      const res = await assign(p.id, agent);
      expect(res.status).toBe(200);
      const row = await searchRow(p.id);
      expect(row).toMatchObject({ status: 'assigned', agent_id: agent.id });
      expect(row.due_at.getTime() - row.assigned_at.getTime()).toBe(7 * 86_400_000);
      expect(await notifs(p.h.id, 'N-31', { kind: 'assigned', searchId: p.id })).toHaveLength(1);
      expect(await notifs(agent.id, 'N-35', { kind: 'assigned', searchId: p.id })).toHaveLength(1);
      expect((await adminCall('POST', `/admin/assisted-searches/${p.id}/assign`, { agentId: agent2.id })).status).toBe(200); // reassign
      const after = await searchRow(p.id);
      expect(after).toMatchObject({ status: 'assigned', agent_id: agent2.id });
      expect(after.due_at.getTime()).toBe(row.due_at.getTime()); // the hunter's window is not extended
      expect(await notifs(agent.id, 'N-35', { kind: 'unassigned', searchId: p.id })).toHaveLength(1);
    });

    it('refuses an unpaid search, a hunter-side caller, a caretaker and an agent who is not enabled', async () => {
      const h = await hunter();
      const id = await draft(h);
      expect([(await assign(id, agent)).status, (await assign(id, agent)).body.code]).toEqual([409, 'ASSISTED_STATE_CHANGED']);
      const p = await paid();
      expect((await call('POST', `/admin/assisted-searches/${p.id}/assign`, p.h.token, { agentId: agent.id })).status).toBe(403);
      const stranger = await register(email('stranger'), 'agent', phone());
      const notEnabled = await assign(p.id, stranger);
      expect([notEnabled.status, notEnabled.body.code]).toEqual([409, 'AGENT_NOT_ENABLED']);
      const caretaker = await register(email('caretaker'), 'agent', phone());
      await db('profiles').where({ user_id: caretaker.id }).update({ agent_type: 'caretaker' });
      expect((await adminCall('PUT', `/admin/assisted-agents/${caretaker.id}`, { isActive: true })).body.code).toBe('AGENT_NOT_ELIGIBLE');
      expect((await assign(p.id, caretaker)).status).toBe(409);
    });

    it('stops at max_open, allows an audited override, and honours the weekly minutes cap', async () => {
      const a = await register(email('cap'), 'agent', phone());
      expect((await enable(a, 1, 60)).status).toBe(200);
      const first = await paid();
      const second = await paid();
      expect((await assign(first.id, a)).status).toBe(200);
      const full = await assign(second.id, a);
      expect([full.status, full.body.code]).toEqual([409, 'AGENT_AT_CAPACITY']);
      expect((await assign(second.id, a, { overrideReason: 'Urgent client' })).status).toBe(200);
      const audit = await db('audit_log').where({ action: 'assisted_search.assign', object_id: second.id }).first();
      expect(audit.changes.overrideReason).toBe('Urgent client');
      // minutes cap: 60 per week is used up by one 60-minute entry
      await mine(a, first.id, '/start');
      expect((await mine(a, first.id, '/time', { minutes: 60, workedOn: daysAhead(0) })).status).toBe(201);
      await expect(Promise.resolve(db('assisted_searches').where({ id: second.id }).update({ status: 'cancelled' }))).rejects.toThrow(); // not allowed without a reason
      const capacity = (await call('GET', '/agent/assisted-capacity', a.token)).body.data;
      expect(capacity).toMatchObject({ enabled: true, maxOpen: 1, open: 2, weeklyMinutesCap: 60, minutesThisWeek: 60 });
    });

    it('lets only one of two concurrent assigns take the last slot (agent row lock)', async () => {
      const a = await register(email('race'), 'agent', phone());
      expect((await enable(a, 1)).status).toBe(200);
      const [one, two] = [await paid(), await paid()];
      const results = await Promise.all([assign(one.id, a), assign(two.id, a)]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(results.find((r) => r.status === 409)!.body.code).toBe('AGENT_AT_CAPACITY');
    });
  });

  // ---- the agent's work ------------------------------------------------------------------------------

  describe('agent work: candidates, viewings, time, outcome', () => {
    let verifiedBuilding: { id: string; typeIds: string[] };
    beforeAll(async () => {
      verifiedBuilding = await seedBuilding({ areaId, listerId: landlord.id, buildingVerified: true, types: [{ categoryId: ref.categoryA, currencyId: ref.kes, vacant: 2, name: 'Two bed' }] });
    });

    it('runs a search from assigned to completed: start, candidates, share, viewings, outcome, KES 600 once', async () => {
      const p = await working();
      expect((await mine(agent, p.id, '/start')).status).toBe(409); // already started
      // outcome needs a shared candidate
      expect((await mine(agent, p.id, '/outcome', { outcome: 'found' })).body.code).toBe('OUTCOME_NEEDS_CANDIDATE');

      const listed = await mine(agent, p.id, '/candidates', { kind: 'listed', spaceTypeId: verifiedBuilding.typeIds[0] });
      expect(listed.status).toBe(201);
      expect((await mine(agent, p.id, '/candidates', { kind: 'listed', spaceTypeId: verifiedBuilding.typeIds[0] })).body.code).toBe('CANDIDATE_EXISTS');
      expect((await mine(agent, p.id, '/candidates', { kind: 'listed', spaceTypeId: '00000000-0000-4000-8000-000000000001' })).body.code).toBe('SPACE_TYPE_NOT_FOUND');
      const unlisted = await mine(agent, p.id, '/candidates', { kind: 'unlisted', title: 'Corner flat', addressText: 'Plot 4, Kilimani', rentKes: 28000, landlordName: 'Mr Otieno', landlordPhone: '+254711000111' });
      expect(unlisted.status).toBe(201);
      const [listedId, unlistedId] = [listed.body.data.id as string, unlisted.body.data.id as string];

      // the unit must be seen before the hunter does, or a viewing is arranged
      expect((await mine(agent, p.id, `/candidates/${unlistedId}/share`)).body.code).toBe('CANDIDATE_NOT_CHECKED');
      expect((await mine(agent, p.id, '/viewings', { candidateId: unlistedId, scheduledFor: hoursAhead(30) })).body.code).toBe('CANDIDATE_NOT_CHECKED');
      expect((await mine(agent, p.id, `/candidates/${unlistedId}/checked`, { note: 'Clean, quiet' })).status).toBe(200);
      expect((await mine(agent, p.id, `/candidates/${unlistedId}/share`)).status).toBe(200);
      expect((await mine(agent, p.id, `/candidates/${listedId}/share`)).status).toBe(200);
      const shared = await notifs(p.h.id, 'N-32', { kind: 'candidate_shared' });
      expect(shared.map((n) => n.payload.azkejaVerified).sort()).toEqual([false, true]); // unlisted is Not Azkeja-verified

      // what the hunter sees: shared candidates, the verified flag, never the landlord's details
      const seen = (await call('GET', `/assisted-searches/${p.id}`, p.h.token)).body.data;
      expect(seen.candidates).toHaveLength(2);
      expect(seen.candidates.find((c: Body) => c.id === unlistedId)).toMatchObject({ azkejaVerified: false, title: 'Corner flat', rentKes: 28000 });
      expect(seen.candidates.find((c: Body) => c.id === listedId).azkejaVerified).toBe(true);
      expect(JSON.stringify(seen)).not.toMatch(/Otieno|254711000111|landlord/i);
      expect(seen.agent).toEqual({ displayName: expect.any(String) });

      // viewings: the first moves the search on and tells the building's maintainers (N-07)
      const v1 = await mine(agent, p.id, '/viewings', { candidateId: listedId, scheduledFor: hoursAhead(30) });
      expect(v1.status).toBe(201);
      expect((await searchRow(p.id)).status).toBe('viewings_arranged');
      expect(await notifs(landlord.id, 'N-07', { kind: 'assisted_viewing', searchId: p.id })).toHaveLength(1);
      expect(await notifs(p.h.id, 'N-32', { kind: 'viewing_scheduled' })).toHaveLength(1);
      expect((await mine(agent, p.id, '/viewings', { candidateId: unlistedId, scheduledFor: new Date(Date.now() - 3_600_000).toISOString() })).body.code).toBe('TIME_IN_PAST');
      expect((await mine(agent, p.id, '/viewings', { candidateId: unlistedId, scheduledFor: hoursAhead(24 * 9) })).body.code).toBe('VIEWING_WINDOW_PASSED');
      expect((await mine(agent, p.id, '/viewings', { candidateId: unlistedId, scheduledFor: hoursAhead(50) })).status).toBe(201);
      expect((await mine(agent, p.id, '/viewings', { candidateId: unlistedId, scheduledFor: hoursAhead(51) })).status).toBe(201);
      const fourth = await mine(agent, p.id, '/viewings', { candidateId: unlistedId, scheduledFor: hoursAhead(52) });
      expect([fourth.status, fourth.body.code]).toEqual([409, 'VIEWING_LIMIT_REACHED']);
      // the hunter cancels one: it still counts; the agent cancelling one frees a place
      const mineViews = (await call('GET', `/assisted-searches/${p.id}`, p.h.token)).body.data.viewings as Body[];
      expect((await call('POST', `/assisted-searches/${p.id}/viewings/${mineViews[2].id}/cancel`, p.h.token)).status).toBe(200);
      expect((await call('POST', `/assisted-searches/${p.id}/viewings/${mineViews[2].id}/cancel`, p.h.token)).body.code).toBe('VIEWING_NOT_CANCELLABLE');
      expect((await mine(agent, p.id, '/viewings', { candidateId: unlistedId, scheduledFor: hoursAhead(53) })).body.code).toBe('VIEWING_LIMIT_REACHED');
      expect((await mine(agent, p.id, `/viewings/${mineViews[1].id}`, { status: 'cancelled_by_agent' }, 'PATCH')).status).toBe(200);
      expect((await mine(agent, p.id, '/viewings', { candidateId: unlistedId, scheduledFor: hoursAhead(54) })).status).toBe(201);

      // close with an outcome: pay accrues now, exactly once, and the landlord's details are dropped
      expect((await logTime(agent, p.id)).status).toBe(201);
      const done = await mine(agent, p.id, '/outcome', { outcome: 'found', summary: 'Two good options shared' });
      expect(done.status).toBe(200);
      expect(done.body.data.status).toBe('completed');
      expect(await ledger(agent.id).then((rows) => rows.filter((r) => r.source_id === p.id))).toMatchObject([{ kind: 'assisted_search', amount_kes: 600 }]);
      expect(await notifs(p.h.id, 'N-33', { kind: 'completed', searchId: p.id })).toHaveLength(1);
      expect((await mine(agent, p.id, '/outcome', { outcome: 'found' })).body.code).toBe('ASSISTED_STATE_CHANGED');
      expect(await db('assisted_search_candidates').where({ search_id: p.id }).whereNotNull('landlord_phone').first()).toBeUndefined();
      // the hunter's contact details are hidden once the search is closed
      const afterwards = (await call('GET', `/agent/assisted-searches/${p.id}`, agent.token)).body.data;
      expect(afterwards.hunter.email).toBeNull();
      expect(afterwards.hunter.phone).toBeNull();
    });

    it('shows the agent the hunter email and phone only while the search is open', async () => {
      const h = await hunter();
      await db('profiles').where({ user_id: h.id }).update({ phone: '+254733000999' });
      const p = await paid(h);
      await assign(p.id, agent);
      const open = (await call('GET', `/agent/assisted-searches/${p.id}`, agent.token)).body.data;
      expect(open.hunter.phone).toBe('+254733000999');
      expect(open.hunter.email).toContain('@');
      expect(open.agreement).toMatchObject({ priceKes: 1500 });
      expect((await call('GET', `/assisted-searches/${p.id}`, h.token)).body.data.agent.displayName).toBeTruthy();
    });

    it('lets only one of two concurrent bookings take the last viewing place (search row lock)', async () => {
      const p = await working();
      const c = (await mine(agent, p.id, '/candidates', { kind: 'listed', spaceTypeId: verifiedBuilding.typeIds[0] })).body.data.id as string;
      expect((await mine(agent, p.id, '/viewings', { candidateId: c, scheduledFor: hoursAhead(26) })).status).toBe(201);
      expect((await mine(agent, p.id, '/viewings', { candidateId: c, scheduledFor: hoursAhead(27) })).status).toBe(201);
      const results = await Promise.all([mine(agent, p.id, '/viewings', { candidateId: c, scheduledFor: hoursAhead(28) }), mine(agent, p.id, '/viewings', { candidateId: c, scheduledFor: hoursAhead(29) })]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(await db('assisted_search_viewings').where({ search_id: p.id }).whereNot({ status: 'cancelled_by_agent' }).count({ n: 'id' }).first()).toMatchObject({ n: '3' });
    });

    it('keeps promotion behind recorded landlord permission and the agent\'s own building', async () => {
      const p = await working();
      const c = (await mine(agent, p.id, '/candidates', { kind: 'unlisted', title: 'Back unit', addressText: 'Lane 2', rentKes: 15000 })).body.data.id as string;
      const own = await seedBuilding({ areaId, listerId: agent.id, types: [{ categoryId: ref.categoryA, currencyId: ref.kes, vacant: 1 }], status: 'draft' });
      expect((await mine(agent, p.id, `/candidates/${c}/promote`, { buildingId: own.id })).body.code).toBe('LANDLORD_PERMISSION_MISSING');
      expect((await mine(agent, p.id, `/candidates/${c}/landlord-permission`, { status: 'granted' })).status).toBe(400); // proof required
      const [file] = await db('files').insert({ public_id: `test/${p.id}`, resource_type: 'image', delivery_type: 'authenticated', format: 'jpg', original_name: 'p.jpg', mime_type: 'image/jpeg', size_bytes: 10, visibility: 'restricted', uploaded_by: agent.id }).returning('id');
      expect((await mine(agent, p.id, `/candidates/${c}/landlord-permission`, { status: 'granted', fileId: file.id })).status).toBe(200);
      const other = await seedBuilding({ areaId, listerId: landlord.id, types: [{ categoryId: ref.categoryA, currencyId: ref.kes, vacant: 1 }] });
      expect((await mine(agent, p.id, `/candidates/${c}/promote`, { buildingId: other.id })).status).toBe(403);
      const promoted = await mine(agent, p.id, `/candidates/${c}/promote`, { buildingId: own.id });
      expect(promoted.status).toBe(200);
      expect((await db('assisted_search_candidates').where({ id: c }).first()).promoted_building_id).toBe(own.id);
    });

    it('sends a nothing-found claim to Admin, which can reject it or refund KES 1,000 and pay the agent KES 600', async () => {
      const p = await working();
      expect((await mine(agent, p.id, '/outcome', { outcome: 'nothing_found', summary: 'Searched Kilimani and Lavington, nothing in budget.' })).body.code).toBe('OUTCOME_NEEDS_TIME_LOG');
      expect((await mine(agent, p.id, '/outcome', { outcome: 'nothing_found', summary: 'short' })).status).toBe(400);
      await logTime(agent, p.id);
      expect((await mine(agent, p.id, '/outcome', { outcome: 'nothing_found', summary: 'Searched Kilimani and Lavington, nothing in budget.' })).status).toBe(200);
      expect((await searchRow(p.id)).status).toBe('refund_pending');
      expect(await ledger(agent.id).then((rows) => rows.filter((r) => r.source_id === p.id))).toHaveLength(0); // the claim alone pays nothing (D4)
      expect(await notifs(admin.id, 'N-36', { kind: 'refund_pending', searchId: p.id })).toHaveLength(1);

      expect((await adminCall('POST', `/admin/assisted-searches/${p.id}/reject-outcome`, { reason: 'Try Westlands too' })).status).toBe(200);
      expect(await searchRow(p.id)).toMatchObject({ status: 'searching', outcome: null });
      expect(await notifs(agent.id, 'N-35', { kind: 'outcome_rejected', searchId: p.id })).toHaveLength(1);
      expect((await mine(agent, p.id, '/outcome', { outcome: 'nothing_found', summary: 'Also searched Westlands, still nothing.' })).status).toBe(200);

      expect((await adminCall('POST', `/admin/assisted-searches/${p.id}/refund`, { amountKes: 2000, reason: 'Nothing found' })).body.code).toBe('REFUND_EXCEEDS_CHARGE');
      const refunded = await adminCall('POST', `/admin/assisted-searches/${p.id}/refund`, { amountKes: 1000, reason: 'Nothing found, KES 500 kept' });
      expect(refunded.status).toBe(200);
      expect(await searchRow(p.id)).toMatchObject({ status: 'refunded', refund_kes: 1000 });
      expect(fake.refunds.filter((r) => r.chargeId === p.chargeId)).toMatchObject([{ amountKes: 1000, actorUserId: admin.id }]);
      expect(await ledger(agent.id).then((rows) => rows.filter((r) => r.source_id === p.id))).toMatchObject([{ kind: 'assisted_search', amount_kes: 600 }]);
      expect(await notifs(p.h.id, 'N-33', { kind: 'nothing_found', refundKes: 1000, retainedKes: 500 })).toHaveLength(1);
      expect((await adminCall('POST', `/admin/assisted-searches/${p.id}/refund`, { amountKes: 1000, reason: 'again' })).body.code).toBe('REFUND_NOT_ALLOWED');
      expect(await db('audit_log').where({ action: 'assisted_search.refund', object_id: p.id }).first()).toBeTruthy();
    });
  });

  // ---- cancel, dispute, ownership --------------------------------------------------------------------

  describe('cancel and dispute', () => {
    it('refunds the full KES 1,500 when the hunter cancels before the agent starts, and refuses after', async () => {
      const early = await assigned();
      const res = await call('POST', `/assisted-searches/${early.id}/cancel`, early.h.token, { reason: 'Found a place myself' });
      expect(res.status).toBe(200);
      expect(await searchRow(early.id)).toMatchObject({ status: 'cancelled', refund_kes: 1500, cancelled_by: early.h.id });
      expect(fake.refunds.filter((r) => r.chargeId === early.chargeId)).toMatchObject([{ amountKes: 1500 }]);
      expect(await ledger(agent.id).then((rows) => rows.filter((r) => r.source_id === early.id))).toHaveLength(0); // no agent pay
      expect(await notifs(agent.id, 'N-35', { kind: 'search_cancelled', searchId: early.id })).toHaveLength(1);
      expect(await notifs(early.h.id, 'N-33', { kind: 'cancelled', searchId: early.id })).toHaveLength(1);

      const started = await working();
      const late = await call('POST', `/assisted-searches/${started.id}/cancel`, started.h.token, { reason: 'Changed my mind' });
      expect([late.status, late.body.code]).toEqual([409, 'CANCEL_NOT_ALLOWED']);
    });

    it('lets Admin cancel a started search with the refund it chooses and pay the agent when ticked', async () => {
      const p = await working();
      await mine(agent, p.id, '/outcome', { outcome: 'found' }); // refused: nothing shared
      const res = await adminCall('POST', `/admin/assisted-searches/${p.id}/cancel`, { reason: 'Hunter unreachable', refundKes: 500, payAgent: true });
      expect(res.status).toBe(200);
      expect(await searchRow(p.id)).toMatchObject({ status: 'cancelled', refund_kes: 500 });
      expect(await ledger(agent.id).then((rows) => rows.filter((r) => r.source_id === p.id))).toMatchObject([{ amount_kes: 600 }]);
      expect((await adminCall('POST', `/admin/assisted-searches/${p.id}/cancel`, { reason: 'twice' })).body.code).toBe('ASSISTED_STATE_CHANGED');
    });

    it('lets a hunter dispute a completed search within the window; Admin refunds and the agent keeps the KES 600', async () => {
      const b = await seedBuilding({ areaId, listerId: landlord.id, types: [{ categoryId: ref.categoryA, currencyId: ref.kes, vacant: 1 }] });
      const p = await working();
      const c = (await mine(agent, p.id, '/candidates', { kind: 'listed', spaceTypeId: b.typeIds[0] })).body.data.id as string;
      await mine(agent, p.id, `/candidates/${c}/share`);
      expect((await mine(agent, p.id, '/outcome', { outcome: 'found' })).status).toBe(200);
      expect((await adminCall('POST', `/admin/assisted-searches/${p.id}/refund`, { amountKes: 1000, reason: 'not disputed' })).body.code).toBe('REFUND_NOT_ALLOWED');
      expect((await call('POST', `/assisted-searches/${p.id}/dispute`, p.h.token, { reason: 'x' })).status).toBe(400);
      expect((await call('POST', `/assisted-searches/${p.id}/dispute`, p.h.token, { reason: 'The places were not as described' })).status).toBe(200);
      expect((await call('POST', `/assisted-searches/${p.id}/dispute`, p.h.token, { reason: 'The places were not as described' })).body.code).toBe('ALREADY_DISPUTED');
      expect(await notifs(admin.id, 'N-36', { kind: 'dispute', searchId: p.id })).toHaveLength(1);
      expect((await adminCall('GET', '/admin/assisted-searches?disputed=1')).body.data.items.map((s: Body) => s.id)).toContain(p.id);
      expect((await adminCall('POST', `/admin/assisted-searches/${p.id}/refund`, { amountKes: 1000, reason: 'Dispute upheld' })).status).toBe(200);
      expect((await searchRow(p.id)).status).toBe('refunded');
      expect(await ledger(agent.id).then((rows) => rows.filter((r) => r.source_id === p.id))).toMatchObject([{ amount_kes: 600 }]); // stays

      const late = await working();
      const c2 = (await mine(agent, late.id, '/candidates', { kind: 'listed', spaceTypeId: b.typeIds[0] })).body.data.id as string;
      await mine(agent, late.id, `/candidates/${c2}/share`);
      await mine(agent, late.id, '/outcome', { outcome: 'found' });
      await db('assisted_searches').where({ id: late.id }).update({ closed_at: new Date(Date.now() - 4 * 86_400_000) });
      expect((await call('POST', `/assisted-searches/${late.id}/dispute`, late.h.token, { reason: 'Too late to say so' })).body.code).toBe('DISPUTE_WINDOW_CLOSED');
    });

    it('answers 404 for another hunter\'s or agent\'s search and 403 for the wrong role', async () => {
      const p = await working();
      const other = await hunter();
      expect((await call('GET', `/assisted-searches/${p.id}`, other.token)).status).toBe(404);
      expect((await call('POST', `/assisted-searches/${p.id}/cancel`, other.token, { reason: 'not mine' })).status).toBe(404);
      expect((await call('GET', `/agent/assisted-searches/${p.id}`, agent2.token)).status).toBe(404);
      expect((await mine(agent2, p.id, '/time', { minutes: 5, workedOn: daysAhead(0) })).status).toBe(404);
      expect((await call('GET', '/agent/assisted-searches', other.token)).status).toBe(403);
      expect((await call('GET', '/admin/assisted-searches', agent.token)).status).toBe(403);
      expect((await call('GET', '/admin/assisted-searches', null)).status).toBe(401);
      expect((await call('GET', `/assisted-searches/${p.id}`, null)).status).toBe(401);
      expect((await call('GET', '/assisted-searches/not-a-uuid', other.token)).status).toBe(400);
      const mineList = (await call('GET', '/assisted-searches', p.h.token)).body.data;
      expect(mineList.items.map((s: Body) => s.id)).toEqual([p.id]);
    });
  });

  // ---- housekeeping ----------------------------------------------------------------------------------

  describe('housekeeping job', () => {
    it('releases a stale unpaid search, but never one whose prompt is still pending', async () => {
      const stale = await hunter();
      const staleId = await draft(stale);
      const staleCharge = (await startPay(stale, staleId)).body.data.chargeId as string;
      await fake.expire(staleCharge);
      const pending = await hunter();
      const pendingId = await draft(pending);
      await startPay(pending, pendingId);
      const fresh = await hunter();
      const freshId = await draft(fresh);
      await startPay(fresh, freshId);
      await fake.fail(fake.lastChargeId());
      await db('assisted_search_charges').whereIn('search_id', [staleId, pendingId]).update({ created_at: new Date(Date.now() - 3 * 3_600_000) });

      const result = await runHousekeeping();
      expect(result.cancelled).toBeGreaterThanOrEqual(1);
      expect(await searchRow(staleId)).toMatchObject({ status: 'cancelled', cancel_reason: 'payment_expired' });
      expect((await searchRow(pendingId)).status).toBe('awaiting_payment');
      expect((await searchRow(freshId)).status).toBe('awaiting_payment'); // not two hours old yet
      expect(await notifs(stale.id, 'N-30', { kind: 'payment_expired', searchId: staleId })).toHaveLength(1);
      await runHousekeeping();
      expect(await notifs(stale.id, 'N-30', { kind: 'payment_expired', searchId: staleId })).toHaveLength(1);
      // the hunter can start again
      expect((await call('POST', '/assisted-searches', stale.token, { areaId, budgetKes: 30000, spaceCategoryId: ref.categoryA, moveInDate: daysAhead(10) })).status).toBe(201);
    });

    it('does not release anything while payments are unavailable', async () => {
      const h = await hunter();
      const id = await draft(h);
      await startPay(h, id);
      await fake.fail(fake.lastChargeId());
      await db('assisted_search_charges').where({ search_id: id }).update({ created_at: new Date(Date.now() - 3 * 3_600_000) });
      setPaymentsPort(null);
      try {
        expect((await runHousekeeping()).skippedPaymentsUnavailable).toBeGreaterThanOrEqual(1);
        expect((await searchRow(id)).status).toBe('awaiting_payment');
      } finally {
        fake.install();
      }
    });

    it('alerts Admins once per search about 24 hours unassigned and about overdue searches', async () => {
      const p = await paid();
      await db('assisted_searches').where({ id: p.id }).update({ paid_at: new Date(Date.now() - 25 * 3_600_000) });
      const o = await working();
      await db('assisted_searches').where({ id: o.id }).update({ due_at: new Date(Date.now() - 3_600_000) });
      await runHousekeeping();
      await runHousekeeping();
      expect(await notifs(admin.id, 'N-36', { kind: 'unassigned_24h', searchId: p.id })).toHaveLength(1);
      expect(await notifs(admin.id, 'N-36', { kind: 'overdue', searchId: o.id })).toHaveLength(1);
      expect((await adminCall('GET', '/admin/assisted-searches?overdue=1')).body.data.items.map((s: Body) => s.id)).toContain(o.id);
      expect((await adminCall('GET', '/admin/assisted-searches?unassigned=1')).body.data.items.map((s: Body) => s.id)).toContain(p.id);
    });
  });

  // ---- admin ------------------------------------------------------------------------------------------

  describe('admin: report, terms, agents', () => {
    it('reports counts, revenue, refunds and minutes', async () => {
      const report = (await adminCall('GET', '/admin/assisted-searches/report')).body.data;
      expect(report.grossKes).toBeGreaterThan(0);
      expect(report.refundedKes).toBeGreaterThan(0);
      expect(report.netKes).toBe(report.grossKes - report.refundedKes);
      expect(report.byStatus.completed).toBeGreaterThanOrEqual(1);
      expect(report.minutesTotal).toBeGreaterThan(0);
      const detail = (await adminCall('GET', `/admin/assisted-searches/${(await db('assisted_searches').where({ status: 'refunded' }).first('id')).id}`)).body.data;
      expect(detail).toMatchObject({ status: 'refunded', refund: { amountKes: 1000 } });
      expect(detail.charges.length).toBeGreaterThan(0);
      expect(detail.hunterContact.email).toContain('@');
    });

    it('shows and sets an agent\'s capacity with the defaults for someone not yet enabled', async () => {
      const fresh = await register(email('fresh'), 'agent', phone());
      expect((await adminCall('GET', `/admin/assisted-agents/${fresh.id}`)).body.data).toMatchObject({ configured: false, maxOpen: 3, weeklyMinutesCap: 480 });
      expect((await adminCall('PUT', `/admin/assisted-agents/${fresh.id}`, { isActive: true })).body.data).toMatchObject({ configured: true, isActive: true, maxOpen: 3, weeklyMinutesCap: 480 });
      expect((await adminCall('PUT', `/admin/assisted-agents/${fresh.id}`, { isActive: true, maxOpen: 0 })).status).toBe(400);
      expect((await adminCall('GET', '/admin/assisted-agents')).body.data.map((a: Body) => a.userId)).toContain(fresh.id);
    });

    it('publishes a new terms version: new searches get it, an accepted agreement keeps the old one', async () => {
      const early = await paid();
      const oldTermsId = (await db('assisted_search_agreements').where({ search_id: early.id }).first()).terms_id;
      const body = { version: `2027-${Date.now()}`, priceKes: 2000, refundKes: 1200, maxViewings: 4, windowDays: 10, bodyEn: 'New terms in English for the test.', bodySw: 'Masharti mapya kwa Kiswahili kwa jaribio.' };
      const res = await adminCall('POST', '/admin/assisted-search-terms', body);
      expect(res.status).toBe(201);
      expect((await adminCall('POST', '/admin/assisted-search-terms', body)).body.code).toBe('TERMS_VERSION_EXISTS');
      expect((await adminCall('POST', '/admin/assisted-search-terms', { ...body, version: 'bad', refundKes: 2000 })).status).toBe(400);
      const h = await hunter();
      expect((await terms(h)).priceKes).toBe(2000);
      const later = await draft(h);
      const stale = await call('POST', `/assisted-searches/${later}/accept-and-pay`, h.token, { termsId: oldTermsId, acceptRefundTerms: true, msisdn: '0712345678' });
      expect(stale.body.code).toBe('TERMS_OUTDATED');
      expect((await startPay(h, later)).status).toBe(202);
      expect(fake.charges.get(fake.lastChargeId())!.amountKes).toBe(2000);
      expect((await db('assisted_search_agreements').where({ search_id: early.id }).first()).terms_id).toBe(oldTermsId);
      await expect(Promise.resolve(db('assisted_search_terms').where({ id: oldTermsId }).update({ price_kes: 1 }))).rejects.toThrow(/append-only/);
    });
  });

  // ---- erasure ------------------------------------------------------------------------------------------

  describe('privacy hook', () => {
    it('refuses to erase a hunter with an open search or an agent with open searches or a balance, and keeps the records afterwards', async () => {
      const p = await working();
      await mine(agent, p.id, '/candidates', { kind: 'unlisted', title: 'Flat', addressText: 'Lane', rentKes: 1000, landlordName: 'Mrs K', landlordPhone: '+254722000333' });
      await expect(assistedSearchPrivacyHook.precheckErasure!(db, p.h.id)).rejects.toMatchObject({ status: 409, code: 'ASSISTED_SEARCH_OPEN' });
      const busy = await register(email('busy'), 'agent', phone());
      await enable(busy);
      const owned = await paid();
      await assign(owned.id, busy);
      await expect(assistedSearchPrivacyHook.precheckErasure!(db, busy.id)).rejects.toMatchObject({ code: 'ASSISTED_AGENT_HAS_OPEN_SEARCHES' });
      await adminCall('POST', `/admin/assisted-searches/${owned.id}/cancel`, { reason: 'test cleanup' });
      await adminCall('POST', '/admin/earnings/adjustments', { userId: busy.id, amountKes: 300, note: 'test balance' });
      await expect(assistedSearchPrivacyHook.precheckErasure!(db, busy.id)).rejects.toMatchObject({ code: 'EARNINGS_BALANCE_OWED' });

      // once the hunter's search is closed, erasure goes through: third-party contacts and free text go, the records stay
      await adminCall('POST', `/admin/assisted-searches/${p.id}/cancel`, { reason: 'closing for the test', refundKes: 100 });
      await assistedSearchPrivacyHook.precheckErasure!(db, p.h.id);
      await db.transaction((trx) => assistedSearchPrivacyHook.erase!(trx, { userId: p.h.id, actorUserId: admin.id }));
      const row = await searchRow(p.id);
      expect(row).toMatchObject({ status: 'cancelled', notes: null });
      expect(await db('assisted_search_agreements').where({ search_id: p.id }).first()).toMatchObject({ notes: 'Near a school' }); // the contract snapshot is retained
      expect(await db('assisted_search_candidates').where({ search_id: p.id }).whereNotNull('landlord_phone').first()).toBeUndefined();

      const exported = (await db.transaction((trx) => assistedSearchPrivacyHook.exportSection!(trx, p.h.id))) as Body;
      expect(exported.assistedSearches.map((s: Body) => s.id)).toContain(p.id);
      expect(JSON.stringify(exported)).not.toMatch(/254722000333|Mrs K/);
    });
  });
});
