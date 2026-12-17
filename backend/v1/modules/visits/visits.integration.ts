import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import db from '../../db/knex.js';
import { generateUuidV7 } from '../../lib/uuid.js';
import { mailTestAddress } from '../../lib/mail-test-address.js';
import { accrueBuildingEarnings } from '../earnings/accrue.js';
import { call, makeArea, referenceData, register, seedBuilding, startApp, stopApp, type Account, type Body } from '../search/search-fixtures.js';
import { sendVisitReminders } from './reminders.js';

beforeAll(startApp);
afterAll(stopApp);

let seq = 0;
const email = (name: string) => mailTestAddress(`vr-${name}-${Date.now()}-${(seq += 1)}`);
const phone = () => `+2547${String(Date.now()).slice(-8)}`.slice(0, 13);
const ledger = (userId: string) => db('earning_entries').where({ user_id: userId }).orderBy('created_at') as Promise<Body[]>;
const balance = async (userId: string) => ((await db('earning_balances_v').where({ user_id: userId }).first('balance_kes')) as Body | undefined)?.balance_kes ?? 0;

describe('weekly visits, vacancy reports and earnings (PostgreSQL integration)', () => {
  let admin: Account;
  let landlord: Account;
  let agent: Account;
  let other: Account;
  let ref: Awaited<ReturnType<typeof referenceData>>;
  let areaId: string;
  const adminCall = (method: string, path: string, body?: unknown) => call(method, path, admin.token, body);

  beforeAll(async () => {
    const login = await call('POST', '/auth/login', null, { email: 'admin@khunt.local', password: 'password' });
    admin = { id: login.body.data.user.id, token: login.body.data.tokens.accessToken };
    landlord = await register(email('landlord'), 'landlord', phone());
    agent = await register(email('agent'), 'agent', phone());
    other = await register(email('other'), 'agent', phone());
    ref = await referenceData();
    areaId = await makeArea('Visits area');
  });

  const building = (vacant: number[], extra: Record<string, unknown> = {}) =>
    seedBuilding({ areaId, listerId: landlord.id, types: vacant.map((v, i) => ({ categoryId: ref.categoryA, currencyId: ref.kes, vacant: v, name: `Type ${i + 1}` })), ...extra });
  const photo = async (owner: string, ageMinutes = 0) => {
    const [f] = await db('files').insert({ public_id: `test/${generateUuidV7()}`, resource_type: 'image', delivery_type: 'authenticated', format: 'jpg', original_name: 'v.jpg', mime_type: 'image/jpeg', size_bytes: 10, visibility: 'restricted', uploaded_by: owner, created_at: new Date(Date.now() - ageMinutes * 60_000) }).returning('id');
    return f.id as string;
  };
  const visit = async (who: Account, b: { id: string; typeIds: string[] }, counts: number[], extra: Record<string, unknown> = {}, photoId?: string) =>
    call('POST', `/buildings/${b.id}/visits`, who.token, { photoFileId: photoId ?? (await photo(who.id)), counts: b.typeIds.map((id, i) => ({ spaceTypeId: id, vacantCount: counts[i] })), ...extra });

  describe('record a visit', () => {
    it('confirms every space type, writes agent_visit events, pays KES 50 once and refuses a second visit this week', async () => {
      const b = await building([1, 0]);
      const res = await visit(agent, b, [1, 3], { note: 'Gate was open' });
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({ earnedKes: 50, visit: { buildingId: b.id, confirmedTypes: 1, changedTypes: 1 } });
      const counts = await db('space_types').whereIn('id', b.typeIds).orderBy('name').select('vacant_count');
      expect(counts.map((c: Body) => c.vacant_count)).toEqual([1, 3]);
      const events = await db('availability_events').whereIn('space_type_id', b.typeIds).where({ source: 'agent_visit' });
      expect(events).toHaveLength(2);
      expect(events.every((e: Body) => e.actor_user_id === agent.id)).toBe(true);
      expect((await ledger(agent.id)).filter((e) => e.kind === 'weekly_verification')).toMatchObject([{ amount_kes: 50, building_id: b.id }]);
      // quiet kind: no e-mail row for the weekly KES 50
      expect(await db('notifications').where({ user_id: agent.id, event_code: 'N-40' }).count({ n: 'id' }).first()).toMatchObject({ n: '0' });

      const again = await visit(agent, b, [1, 3]);
      expect([again.status, again.body.code]).toEqual([409, 'VISIT_ALREADY_RECORDED_THIS_WEEK']);
      expect(await db('building_visits').where({ building_id: b.id }).count({ n: 'id' }).first()).toMatchObject({ n: '1' });
      expect((await db('building_visits').where({ building_id: b.id }).first()).visit_week).toBeTruthy();
    });

    it('refuses incomplete, duplicate or foreign counts, and anything that looks like a location or a client time', async () => {
      const b = await building([1, 1]);
      const missing = await call('POST', `/buildings/${b.id}/visits`, agent.token, { photoFileId: await photo(agent.id), counts: [{ spaceTypeId: b.typeIds[0], vacantCount: 1 }] });
      expect([missing.status, missing.body.code]).toEqual([400, 'VISIT_COUNTS_INCOMPLETE']);
      const dupe = await call('POST', `/buildings/${b.id}/visits`, agent.token, { photoFileId: await photo(agent.id), counts: [{ spaceTypeId: b.typeIds[0], vacantCount: 1 }, { spaceTypeId: b.typeIds[0], vacantCount: 1 }] });
      expect(dupe.body.code).toBe('VISIT_COUNTS_INCOMPLETE');
      for (const extra of [{ lat: -1.2 }, { longitude: 36.8 }, { location: 'x' }, { visitedAt: '2026-01-01T00:00:00Z' }]) {
        expect((await visit(agent, b, [1, 1], extra)).status).toBe(400);
      }
      expect(await db('building_visits').where({ building_id: b.id }).first()).toBeUndefined();
      expect((await db('building_visits').columnInfo()) as Body).not.toHaveProperty('latitude');
    });

    it('needs a recent, restricted, unused photo of the agent\'s own', async () => {
      const b = await building([1]);
      expect((await visit(agent, b, [1], {}, await photo(agent.id, 120))).body.code).toBe('VISIT_PHOTO_INVALID'); // older than 60 minutes
      expect((await visit(agent, b, [1], {}, await photo(other.id))).body.code).toBe('VISIT_PHOTO_INVALID'); // someone else's
      expect((await visit(agent, b, [1], {}, generateUuidV7())).body.code).toBe('VISIT_PHOTO_INVALID'); // unknown
      const [pub] = await db('files').insert({ public_id: `test/${generateUuidV7()}`, resource_type: 'image', delivery_type: 'upload', format: 'jpg', original_name: 'x.jpg', mime_type: 'image/jpeg', size_bytes: 10, visibility: 'public', uploaded_by: agent.id }).returning('id');
      expect((await visit(agent, b, [1], {}, pub.id)).body.code).toBe('VISIT_PHOTO_INVALID'); // public file
      const used = await photo(agent.id);
      expect((await visit(agent, b, [1], {}, used)).status).toBe(201);
      const b2 = await building([1]);
      expect((await visit(agent, b2, [1], {}, used)).body.code).toBe('VISIT_PHOTO_INVALID'); // reused
    });

    it('refuses an unpublished building, a client, a caretaker and no token; the agent need not own the building', async () => {
      const draft = await building([1], { status: 'draft' });
      expect((await visit(agent, draft, [1])).body.code).toBe('BUILDING_NOT_PUBLISHED');
      const b = await building([1]);
      const client = await register(email('client'), 'client');
      expect((await visit(client, b, [1])).status).toBe(403);
      const caretaker = await register(email('ct'), 'agent', phone());
      await db('profiles').where({ user_id: caretaker.id }).update({ agent_type: 'caretaker' });
      expect((await visit(caretaker, b, [1])).status).toBe(403);
      expect((await call('POST', `/buildings/${b.id}/visits`, null, {})).status).toBe(401);
      expect((await call('POST', '/buildings/not-a-uuid/visits', agent.token, {})).status).toBe(400);
      expect((await visit(other, b, [1])).status).toBe(201);
    });

    it('lets only one of two racing visits through', async () => {
      const b = await building([1]);
      const [p1, p2] = [await photo(agent.id), await photo(other.id)];
      const results = await Promise.all([visit(agent, b, [1], {}, p1), visit(other, b, [1], {}, p2)]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(await db('earning_entries').where({ building_id: b.id, kind: 'weekly_verification' }).count({ n: 'id' }).first()).toMatchObject({ n: '1' });
    });
  });

  describe('admin: reject, spot check, coverage, assignment', () => {
    it('rejects a visit: reverses the KES 50, frees the week, and refuses a second rejection', async () => {
      const b = await building([2]);
      const done = await visit(agent, b, [2]);
      const id = done.body.data.visit.id as string;
      const before = await balance(agent.id);
      expect((await call('POST', `/admin/visits/${id}/reject`, agent.token, { reason: 'Photo is not of the building' })).status).toBe(403);
      expect((await adminCall('POST', `/admin/visits/${id}/reject`, { reason: 'x' })).status).toBe(400);
      const res = await adminCall('POST', `/admin/visits/${id}/reject`, { reason: 'Photo is not of the building' });
      expect(res.body.data).toMatchObject({ status: 'rejected', reversedKes: 50 });
      expect(await balance(agent.id)).toBe(before - 50);
      expect((await adminCall('POST', `/admin/visits/${id}/reject`, { reason: 'Photo is not of the building' })).body.code).toBe('VISIT_ALREADY_REJECTED');
      expect((await visit(agent, b, [2])).status).toBe(201); // the week's slot is free again
      expect((await adminCall('GET', `/admin/visits?status=rejected&buildingId=${b.id}`)).body.data.items.map((v: Body) => v.id)).toEqual([id]);
      expect(await db('audit_log').where({ action: 'visit.reject', object_id: id }).first()).toBeTruthy();
    });

    it('records a spot check once; a failed one takes back the KES 50', async () => {
      const b = await building([1]);
      const id = (await visit(agent, b, [1])).body.data.visit.id as string;
      expect((await adminCall('POST', `/admin/visits/${id}/spot-check`, { result: 'maybe' })).status).toBe(400);
      const before = await balance(agent.id);
      expect((await adminCall('POST', `/admin/visits/${id}/spot-check`, { result: 'failed', note: 'Count was wrong' })).body.data).toMatchObject({ spotResult: 'failed', reversedKes: 50 });
      expect(await balance(agent.id)).toBe(before - 50);
      expect((await adminCall('POST', `/admin/visits/${id}/spot-check`, { result: 'ok' })).body.code).toBe('SPOT_CHECK_ALREADY_RECORDED');
      const b2 = await building([1]);
      const id2 = (await visit(other, b2, [1])).body.data.visit.id as string;
      const okBefore = await balance(other.id);
      expect((await adminCall('POST', `/admin/visits/${id2}/spot-check`, { result: 'ok' })).body.data.reversedKes).toBe(0);
      expect(await balance(other.id)).toBe(okBefore);
    });

    it('serves a stable spot-check sample of unchecked visits and a coverage report', async () => {
      const sample = (await adminCall('GET', '/admin/visits/spot-check-sample')).body.data;
      expect(sample.percent).toBe(10);
      expect(sample.items.length).toBe(Math.ceil((sample.population * 10) / 100));
      expect(sample.items.every((v: Body) => v.status === 'recorded' && v.spotResult === null)).toBe(true);
      expect((await adminCall('GET', '/admin/visits/spot-check-sample')).body.data.items.map((v: Body) => v.id)).toEqual(sample.items.map((v: Body) => v.id));
      const b = await building([1]);
      const cov = (await adminCall('GET', '/admin/visits/coverage')).body.data;
      expect(cov.buildings.find((x: Body) => x.buildingId === b.id)).toMatchObject({ lastVisitAt: null, daysSinceLastVisit: null, assignedAgent: null });
      expect(cov.percentVisitedLast7Days).toBeGreaterThanOrEqual(0);
      expect((await call('GET', '/admin/visits/coverage', agent.token)).status).toBe(403);
    });

    it('assigns a visit agent (agents only), lists due buildings, and sends one combined reminder a day', async () => {
      const b1 = await building([1]);
      const b2 = await building([1]);
      const watcher = await register(email('watcher'), 'agent', phone());
      expect((await adminCall('PUT', `/admin/buildings/${b1.id}/visit-agent`, { agentId: landlord.id })).body.code).toBe('AGENT_NOT_ELIGIBLE');
      expect((await adminCall('PUT', `/admin/buildings/${b1.id}/visit-agent`, { agentId: watcher.id })).status).toBe(200);
      expect((await adminCall('PUT', `/admin/buildings/${b2.id}/visit-agent`, { agentId: watcher.id })).status).toBe(200);
      expect((await adminCall('PUT', `/admin/buildings/${b2.id}/visit-agent`, { agentId: other.id })).status).toBe(200); // moves it
      let due = (await call('GET', '/agent/visits/due', watcher.token)).body.data as Body[];
      expect(due).toMatchObject([{ buildingId: b1.id, state: 'due', lastVisitAt: null }]);
      await db('agent_building_assignments').where({ building_id: b1.id, agent_id: watcher.id }).update({ created_at: new Date(Date.now() - 6 * 86_400_000) });
      expect(await sendVisitReminders()).toMatchObject({ agents: 1 });
      expect(await sendVisitReminders()).toMatchObject({ agents: 0 }); // once a day
      const mails = await db('notifications').where({ user_id: watcher.id, event_code: 'N-41' });
      expect(mails).toHaveLength(1);
      expect(mails[0].payload).toMatchObject({ kind: 'visits_due', count: 1 });
      await db('agent_building_assignments').where({ building_id: b1.id, agent_id: watcher.id }).update({ created_at: new Date(Date.now() - 12 * 86_400_000) });
      due = (await call('GET', '/agent/visits/due', watcher.token)).body.data;
      expect(due[0].state).toBe('overdue');
      expect((await visit(watcher, b1, [1])).status).toBe(201);
      expect((await call('GET', '/agent/visits/due', watcher.token)).body.data[0].state).toBe('ok');
      expect((await call('GET', '/agent/visits', watcher.token)).body.data.items).toHaveLength(1);
      expect((await call('GET', '/agent/visits/due', landlord.token)).status).toBe(403);
    });
  });

  describe('caretaker vacancy reports and the tip', () => {
    let caretaker: Account;
    let stranger: Account;
    const asCaretaker = async (name: string) => {
      const a = await register(email(name), 'agent', phone());
      await db('profiles').where({ user_id: a.id }).update({ agent_type: 'caretaker' });
      return a;
    };
    beforeAll(async () => {
      caretaker = await asCaretaker('caretaker');
      stranger = await asCaretaker('stranger');
    });
    const report = (who: Account, spaceTypeId: string, vacantCount: number, note?: string) => call('POST', '/caretaker/vacancy-reports', who.token, { spaceTypeId, vacantCount, note });
    const decide = (id: string, genuine: boolean, note?: string) => call('POST', `/agent/vacancy-reports/${id}/decide`, agent.token, { genuine, note });
    const notified = (userId: string, code: string) => db('notifications').where({ user_id: userId, event_code: code });

    it('applies the count at once, then pays KES 100 once the landlord consent exists and an agent confirms', async () => {
      const b = await seedBuilding({ areaId, listerId: landlord.id, maintainers: [caretaker.id], types: [{ categoryId: ref.categoryA, currencyId: ref.kes, vacant: 0 }] });
      const t = b.typeIds[0]!;
      const sent = await report(caretaker, t, 2, 'Tenant moved out');
      expect(sent.status).toBe(201);
      expect(sent.body.data).toMatchObject({ status: 'submitted', oldCount: 0, newCount: 2, rewardEligible: true });
      expect((await db('space_types').where({ id: t }).first()).vacant_count).toBe(2);
      expect(await db('availability_events').where({ space_type_id: t, source: 'caretaker_report' }).count({ n: 'id' }).first()).toMatchObject({ n: '1' });
      expect((await ledger(caretaker.id)).filter((e) => e.kind === 'caretaker_vacancy_report')).toHaveLength(0); // nothing until confirmed

      expect((await call('GET', '/agent/vacancy-reports', agent.token)).body.data.items.map((r: Body) => r.id)).toContain(sent.body.data.id);
      const blocked = await decide(sent.body.data.id, true);
      expect([blocked.status, blocked.body.code]).toEqual([409, 'LANDLORD_REWARD_CONSENT_MISSING']);
      expect((await db('caretaker_vacancy_reports').where({ id: sent.body.data.id }).first()).status).toBe('submitted');

      expect((await call('POST', `/agent/buildings/${b.id}/reward-consent`, agent.token, { agreedAt: new Date(Date.now() + 86_400_000).toISOString() })).status).toBe(400);
      expect((await call('POST', `/agent/buildings/${b.id}/reward-consent`, agent.token, { agreedAt: new Date(Date.now() - 3_600_000).toISOString() })).status).toBe(201);
      expect((await call('POST', `/agent/buildings/${b.id}/reward-consent`, agent.token, { agreedAt: new Date(Date.now() - 3_600_000).toISOString() })).body.code).toBe('CONSENT_ALREADY_RECORDED');
      expect((await call('POST', `/agent/vacancy-reports/${sent.body.data.id}/decide`, caretaker.token, { genuine: true })).status).toBe(403); // a caretaker cannot confirm
      const ok = await decide(sent.body.data.id, true);
      expect(ok.body.data).toMatchObject({ status: 'confirmed', rewarded: true });
      expect((await ledger(caretaker.id)).filter((e) => e.kind === 'caretaker_vacancy_report')).toMatchObject([{ amount_kes: 100, building_id: b.id }]);
      expect(await notified(caretaker.id, 'N-43')).toHaveLength(1);
      expect((await notified(landlord.id, 'N-44')).length).toBeGreaterThanOrEqual(1);
      expect((await decide(sent.body.data.id, true)).body.code).toBe('REPORT_ALREADY_DECIDED');

      // inside the cooldown a second report from 0 to some is confirmed but not rewarded
      await db('space_types').where({ id: t }).update({ vacant_count: 0 });
      const second = await report(caretaker, t, 1);
      expect(second.body.data.rewardEligible).toBe(false);
      expect((await decide(second.body.data.id, true)).body.data).toMatchObject({ status: 'confirmed', rewarded: false });
      expect((await ledger(caretaker.id)).filter((e) => e.kind === 'caretaker_vacancy_report')).toHaveLength(1);

      // a revoked consent stops later rewards
      expect((await adminCall('POST', `/admin/buildings/${b.id}/reward-consent/revoke`)).status).toBe(200);
      expect((await adminCall('POST', `/admin/buildings/${b.id}/reward-consent/revoke`)).body.code).toBe('CONSENT_NOT_FOUND');
      expect((await adminCall('GET', '/admin/vacancy-reports?status=confirmed')).body.data.items.length).toBeGreaterThanOrEqual(2);
    });

    it('lets only a maintainer of the building report, and takes a rejection without a reward', async () => {
      const b = await seedBuilding({ areaId, listerId: landlord.id, maintainers: [caretaker.id], types: [{ categoryId: ref.categoryA, currencyId: ref.kes, vacant: 0 }] });
      const t = b.typeIds[0]!;
      const denied = await report(stranger, t, 1);
      expect([denied.status, denied.body.code]).toEqual([403, 'NOT_A_MAINTAINER']);
      expect((await db('space_types').where({ id: t }).first()).vacant_count).toBe(0);
      expect((await report(caretaker, '00000000-0000-4000-8000-000000000009', 1)).status).toBe(404);
      expect((await call('POST', '/caretaker/vacancy-reports', agent.token, { spaceTypeId: t, vacantCount: 1 })).status).toBe(403); // an agent is not a caretaker
      const sent = await report(caretaker, t, 1);
      const before = await balance(caretaker.id);
      expect((await decide(sent.body.data.id, false, 'Unit is occupied')).body.data).toMatchObject({ status: 'rejected', rewarded: false });
      expect(await balance(caretaker.id)).toBe(before);
      expect((await notified(caretaker.id, 'N-43')).length).toBeGreaterThanOrEqual(1);
      expect((await call('GET', '/caretaker/vacancy-reports', caretaker.token)).body.data.items.length).toBeGreaterThanOrEqual(2);
      expect((await call('GET', '/caretaker/vacancy-reports', stranger.token)).body.data.items).toHaveLength(0);
    });
  });

  describe('earnings ledger, payouts and the building-approval accrual', () => {
    it('shows the balance, rejects an over-payout and a duplicate receipt, and a void restores the balance', async () => {
      const earner = await register(email('earner'), 'agent', phone());
      expect((await adminCall('POST', '/admin/earnings/adjustments', { userId: earner.id, amountKes: 500, note: 'Goodwill credit' })).status).toBe(201);
      expect((await call('GET', '/me/earnings', earner.token)).body.data).toMatchObject({ balance: { balanceKes: 500, earnedKes: 500 }, entries: [{ kind: 'adjustment', amountKes: 500 }] });
      const pay = (amountKes: number, receipt: string, userId = earner.id) => adminCall('POST', '/admin/earnings/payouts', { userId, amountKes, mpesaReceipt: receipt, paidAt: new Date().toISOString() });
      expect((await pay(501, 'RCPT0001')).body.code).toBe('PAYOUT_EXCEEDS_BALANCE');
      const first = await pay(300, 'RCPT0002');
      expect(first.status).toBe(201);
      expect(first.body.data.balanceKes).toBe(200);
      expect((await pay(100, 'rcpt0002')).body.code).toBe('RECEIPT_ALREADY_RECORDED');
      expect((await call('POST', '/admin/earnings/payouts', earner.token, {})).status).toBe(403);
      expect((await adminCall('POST', `/admin/earnings/payouts/${first.body.data.id}/void`, { reason: 'Sent to wrong number' })).body.data.balance).toMatchObject({ balanceKes: 500 });
      expect((await adminCall('POST', `/admin/earnings/payouts/${first.body.data.id}/void`, { reason: 'again please' })).body.code).toBe('ALREADY_VOIDED');
      await expect(Promise.resolve(db('earning_payouts').where({ id: first.body.data.id }).update({ amount_kes: 1 }))).rejects.toThrow();
      await expect(Promise.resolve(db('earning_entries').where({ user_id: earner.id }).update({ amount_kes: 9999 }))).rejects.toThrow(/append-only/);
      const nobody = await register(email('nophone'), 'agent');
      await adminCall('POST', '/admin/earnings/adjustments', { userId: nobody.id, amountKes: 100, note: 'Credit for test' });
      expect((await pay(100, 'RCPT0003', nobody.id)).body.code).toBe('PAYEE_HAS_NO_PHONE');
      expect((await adminCall('GET', `/admin/earnings/users/${earner.id}`)).body.data.entries).toHaveLength(1);
      const summary = (await adminCall('GET', '/admin/earnings/summary')).body.data;
      expect(summary.users.find((u: Body) => u.userId === earner.id)).toMatchObject({ balanceKes: 500 });
    });

    it('reverses an earned entry once, and refuses to reverse an adjustment', async () => {
      const earner = await register(email('rev'), 'agent', phone());
      const adj = await adminCall('POST', '/admin/earnings/adjustments', { userId: earner.id, amountKes: 200, note: 'Credit for reversal' });
      const credit = (await db('earning_entries').where({ user_id: earner.id }).first()) as Body;
      expect((await adminCall('POST', `/admin/earnings/entries/${credit.id}/reverse`, { reason: 'Not reversible' })).body.code).toBe('NOT_REVERSIBLE');
      const b = await building([1]);
      expect((await visit(earner, b, [1])).status).toBe(201);
      const entry = (await db('earning_entries').where({ user_id: earner.id, kind: 'weekly_verification' }).first()) as Body;
      expect(adj.body.data.balance.balanceKes).toBe(200);
      expect((await adminCall('POST', `/admin/earnings/entries/${entry.id}/reverse`, { reason: 'Credited in error' })).status).toBe(200);
      expect(await balance(earner.id)).toBe(200);
      expect((await adminCall('POST', `/admin/earnings/entries/${entry.id}/reverse`, { reason: 'Twice by mistake' })).body.code).toBe('ALREADY_REVERSED');
    });

    it('accrues KES 100 for each approved building the agent submitted, exactly once, however often the job runs', async () => {
      const approve = (buildingId: string, submittedBy: string) =>
        db.transaction(async (trx) => {
          await trx.raw("SET LOCAL khunt.verification_writer = 'on'");
          const [c] = await trx('verification_cases').insert({ subject_type: 'building', subject_building_id: buildingId, origin: 'applicant', submitted_by: submittedBy }).returning('id');
          await trx('verification_cases').where({ id: c.id }).update({ status: 'approved', decided_by: admin.id, decided_at: trx.fn.now() });
        });
      const submitter = await register(email('submitter'), 'agent', phone());
      const b = await building([1]);
      await approve(b.id, submitter.id);
      const run = await Promise.all([accrueBuildingEarnings(), accrueBuildingEarnings()]);
      expect(run.reduce((n, r) => n + r.paid, 0)).toBe(1);
      expect((await accrueBuildingEarnings()).paid).toBe(0);
      expect((await ledger(submitter.id)).filter((e) => e.kind === 'building_approved')).toMatchObject([{ amount_kes: 100, building_id: b.id }]);
      // a landlord's own approved building pays nobody
      const own = await building([1]);
      await approve(own.id, landlord.id);
      await accrueBuildingEarnings();
      expect(await ledger(landlord.id)).toHaveLength(0);
    });
  });
});
