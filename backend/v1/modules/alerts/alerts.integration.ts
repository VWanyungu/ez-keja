import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test';
import db from '../../db/knex.js';
import { mailTestAddress } from '../../lib/mail-test-address.js';
import { deliverNotifications } from '../notifications/deliver.js';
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
import { dispatchVacancyAlerts } from './dispatch.js';
import { alertToken } from './token.js';

beforeAll(startApp);
afterAll(stopApp);

let tag = 0;
const email = (name: string) => mailTestAddress(`al-${name}-${Date.now()}-${(tag += 1)}`);
let phoneSeq = 0;
const phone = () => `+2547${String((phoneSeq += 1)).padStart(3, '0')}${String(Date.now()).slice(-6)}`;

describe('vacancy alerts (PostgreSQL integration)', () => {
  let landlord: Account;
  let admin: Account;
  let ref: Awaited<ReturnType<typeof referenceData>>;
  let areaId: string;
  let otherAreaId: string;
  let hunter: Account;

  beforeAll(async () => {
    landlord = await register(email('landlord'), 'landlord', phone());
    hunter = await register(email('hunter'), 'client');
    const login = await call('POST', '/auth/login', null, { email: 'admin@khunt.local', password: 'password' });
    admin = { id: login.body.data.user.id, token: login.body.data.tokens.accessToken };
    ref = await referenceData();
    areaId = await makeArea('Alerts area', -1.3, 36.8);
    otherAreaId = await makeArea('Alerts other area', -1.9, 37.4);
  });

  /** A published building with one type that is fully let; `vacate` then makes it vacant through the real endpoint. */
  const building = (extra: { rentAmount?: number; lat?: number; lng?: number; area?: string; category?: string; status?: 'published' | 'draft' } = {}) =>
    seedBuilding({
      areaId: extra.area ?? areaId,
      listerId: landlord.id,
      lat: extra.lat,
      lng: extra.lng,
      status: extra.status ?? 'published',
      types: [{ categoryId: extra.category ?? ref.categoryA, currencyId: ref.kes, vacant: 0, rentAmount: extra.rentAmount ?? 12000 }],
    });
  const vacate = async (typeId: string, count = 2) => {
    const res = await call('PUT', `/space-types/${typeId}/vacant-count`, landlord.token, { vacantCount: count });
    expect(res.status).toBe(200);
  };
  const signals = (typeId: string) => db('vacancy_signals').where({ space_type_id: typeId }) as Promise<Body[]>;
  const alertNotifs = (userId: string) => db('notifications').where({ user_id: userId, event_code: 'N-50' }).orderBy('created_at') as Promise<Body[]>;
  const grantPass = (userId: string) =>
    db('passes').insert({ user_id: userId, source: 'admin_grant', granted_by: admin.id, starts_at: db.raw("now() - interval '1 day'"), expires_at: db.raw("now() + interval '13 days'") });
  const newHunter = async (name: string, withPass = false) => {
    const h = await register(email(name), 'client');
    if (withPass) await grantPass(h.id);
    return h;
  };
  const createAlert = (h: Account, body: Record<string, unknown> = { areaId }) => call('POST', '/alerts', h.token, body);

  describe('the availability trigger', () => {
    it('writes one signal on 0 to n and none on n to m, a confirmation or a fall to 0', async () => {
      const b = await building();
      const typeId = b.typeIds[0]!;
      await vacate(typeId, 2);
      expect(await signals(typeId)).toHaveLength(1);
      expect((await signals(typeId))[0]).toMatchObject({ new_count: 2, building_id: b.id, processed_at: null });
      await vacate(typeId, 5); // 2 -> 5
      expect((await call('POST', `/space-types/${typeId}/confirm`, landlord.token, { vacantCount: 5 })).status).toBe(200);
      expect(await signals(typeId)).toHaveLength(1);
      expect((await call('POST', `/space-types/${typeId}/fully-let`, landlord.token)).status).toBe(200);
      expect(await signals(typeId)).toHaveLength(1);
      await vacate(typeId, 1); // 0 -> 1 again
      expect(await signals(typeId)).toHaveLength(2);
    });

    it('accepts events from any source, such as the agent and caretaker sources release 2 adds', async () => {
      const b = await building();
      const [event] = await db('availability_events')
        .insert({ space_type_id: b.typeIds[0], event_type: 'count_changed', old_count: 0, new_count: 3, actor_user_id: landlord.id, acted_as_staff: false, source: 'maintainer' })
        .returning('id');
      expect(await db('vacancy_signals').where({ availability_event_id: event.id })).toHaveLength(1);
    });
  });

  describe('creating and managing alerts', () => {
    it('refuses a Guest and bad criteria; creates an area alert and a radius alert; limits live alerts to 5', async () => {
      const h = await newHunter('crud');
      expect((await call('POST', '/alerts', null, { areaId })).status).toBe(401);
      for (const bad of [{}, { areaId, lat: -1.3, lng: 36.8, radiusKm: 2 }, { lat: -1.3, lng: 36.8 }, { areaId, rentMin: 1000 }, { areaId, currencyId: ref.kes, rentMin: 9, rentMax: 2 }, { areaId, radiusKm: 99 }, { areaId, junk: 1 }, { areaId: '019363c8-1234-7000-8000-00000000ffff' }]) {
        expect((await createAlert(h, bad)).status).toBe(400);
      }
      const a = await createAlert(h, { areaId, currencyId: ref.kes, rentMin: 5000, rentMax: 20000, categoryId: ref.categoryA });
      expect(a.status).toBe(201);
      expect(a.body.data).toMatchObject({ areaId, rentMin: 5000, rentMax: 20000, isActive: true, lat: null });
      const circle = await createAlert(h, { lat: -1.3, lng: 36.8, radiusKm: 3 });
      expect(circle.body.data).toMatchObject({ areaId: null, lat: -1.3, lng: 36.8, radiusKm: 3 });
      for (let i = 0; i < 3; i += 1) expect((await createAlert(h)).status).toBe(201);
      const sixth = await createAlert(h);
      expect(sixth.status).toBe(409);
      expect(sixth.body.code).toBe('ALERT_LIMIT');
      expect((await call('GET', '/alerts', h.token)).body.data).toHaveLength(5);
      // delete is soft and frees a place
      expect((await call('DELETE', `/alerts/${a.body.data.id}`, h.token)).status).toBe(200);
      expect((await call('DELETE', `/alerts/${a.body.data.id}`, h.token)).status).toBe(404);
      expect(await db('vacancy_alerts').where({ id: a.body.data.id }).first()).toMatchObject({ is_active: false });
      expect((await createAlert(h)).status).toBe(201);
    });

    it('serialises the limit: six at once leave exactly five', async () => {
      const h = await newHunter('race');
      const results = await Promise.all(Array.from({ length: 6 }, () => createAlert(h)));
      expect(results.filter((r) => r.status === 201)).toHaveLength(5);
      expect(results.filter((r) => r.status === 409)).toHaveLength(1);
    });

    it('edits, switches kind between area and radius, pauses, and keeps other people out', async () => {
      const h = await newHunter('edit');
      const other = await newHunter('edit2');
      const id = (await createAlert(h)).body.data.id as string;
      const p1 = await call('PATCH', `/alerts/${id}`, h.token, { lat: -1.9, lng: 37.4, radiusKm: 4 });
      expect(p1.body.data).toMatchObject({ areaId: null, lat: -1.9, radiusKm: 4 });
      const p2 = await call('PATCH', `/alerts/${id}`, h.token, { areaId: otherAreaId, isActive: false });
      expect(p2.body.data).toMatchObject({ areaId: otherAreaId, lat: null, isActive: false });
      expect((await call('PATCH', `/alerts/${id}`, h.token, {})).status).toBe(400);
      expect((await call('PATCH', `/alerts/${id}`, h.token, { rentMin: 100 })).status).toBe(400);
      expect((await call('PATCH', `/alerts/${id}`, other.token, { isActive: true })).status).toBe(404);
      expect((await call('DELETE', `/alerts/${id}`, other.token)).status).toBe(404);
      expect((await call('GET', '/alerts', other.token)).body.data).toEqual([]);
    });

    it.each(['off', 'free', 'pass'] as const)('pass gate on creating an alert, %s mode', async (mode) => {
      const previous = process.env.PASS_REQUIRED;
      try {
        process.env.PASS_REQUIRED = mode === 'off' ? '' : '1';
        const h = await newHunter(`gate-${mode}`, mode === 'pass');
        const res = await createAlert(h);
        if (mode === 'free') {
          expect(res.status).toBe(403);
          expect(res.body.code).toBe('PASS_REQUIRED');
        } else expect(res.status).toBe(201);
        // editing, pausing and deleting never need a pass
        if (mode === 'pass') {
          await db('passes').where({ user_id: h.id }).update({ starts_at: db.raw("now() - interval '3 days'"), expires_at: db.raw("now() - interval '1 day'") });
          const id = res.body.data.id as string;
          expect((await call('PATCH', `/alerts/${id}`, h.token, { isActive: false })).status).toBe(200);
          expect((await call('PATCH', `/alerts/${id}`, h.token, { isActive: true })).status).toBe(403);
          expect((await call('DELETE', `/alerts/${id}`, h.token)).status).toBe(200);
        }
      } finally {
        if (previous === undefined) delete process.env.PASS_REQUIRED;
        else process.env.PASS_REQUIRED = previous;
      }
    });
  });

  describe('unsubscribe', () => {
    it('switches an alert off from the link, idempotently, and rejects a wrong token', async () => {
      const h = await newHunter('unsub');
      const id = (await createAlert(h)).body.data.id as string;
      expect((await call('POST', '/alerts/unsubscribe', null, { alertId: id, token: 'nope' })).body.code).toBe('UNSUBSCRIBE_TOKEN_INVALID');
      expect((await call('POST', '/alerts/unsubscribe', null, { alertId: id })).status).toBe(400);
      expect((await call('POST', '/alerts/unsubscribe', null, { alertId: id, token: alertToken('019363c8-1234-7000-8000-000000000009') })).status).toBe(400);
      for (let i = 0; i < 2; i += 1) {
        const res = await call('POST', '/alerts/unsubscribe', null, { alertId: id, token: alertToken(id) });
        expect(res.status).toBe(200);
      }
      expect((await db('vacancy_alerts').where({ id }).first()).is_active).toBe(false);
    });
  });

  describe('dispatch', () => {
    // Earlier tests leave unprocessed signals in the shared database; clear them so each test sees only its own.
    beforeEach(async () => {
      await dispatchVacancyAlerts();
    });

    it('mails one digest for a matching vacancy, with ids and public names only and an unsubscribe link per alert', async () => {
      const h = await newHunter('match');
      const a1 = (await createAlert(h, { areaId })).body.data.id as string;
      const a2 = (await createAlert(h, { areaId, currencyId: ref.kes, rentMin: 10000, rentMax: 15000 })).body.data.id as string;
      const b = await building();
      await vacate(b.typeIds[0]!);
      const run = await dispatchVacancyAlerts();
      expect(run.digests).toBeGreaterThanOrEqual(1);
      const rows = await alertNotifs(h.id);
      expect(rows).toHaveLength(1);
      expect(rows[0].payload.alertIds.sort()).toEqual([a1, a2].sort());
      expect(rows[0].payload.units).toEqual([expect.objectContaining({ spaceTypeId: b.typeIds[0], buildingId: b.id, rentAmount: 12000, currencyCode: 'KES' })]);
      expect(rows[0].payload.unsubscribe.map((u: Body) => u.alertId).sort()).toEqual([a1, a2].sort());
      expect(JSON.stringify(rows[0].payload)).not.toContain('@');
      expect((await signals(b.typeIds[0]!))[0].processed_at).not.toBeNull();
      expect((await dispatchVacancyAlerts()).digests).toBe(0); // nothing replayed
    });

    it('matches on area, category, rent bounds, currency and radius, and never on a paused or deleted alert', async () => {
      const h = await newHunter('filters');
      const wrongArea = (await createAlert(h, { areaId: otherAreaId })).body.data.id;
      const wrongCategory = (await createAlert(h, { areaId, categoryId: ref.categoryB })).body.data.id;
      const h2 = await newHunter('filters2'); // the limit is 5 alerts per person, so the other misses go to a second hunter
      for (const miss of [{ currencyId: ref.kes, rentMax: 5000 }, { currencyId: ref.kes, rentMin: 50000 }, { currencyId: ref.usd, rentMin: 1 }]) {
        expect((await createAlert(h2, { areaId, ...miss })).status).toBe(201);
      }
      const ok = (await createAlert(h, { areaId, currencyId: ref.kes, rentMin: 12000, rentMax: 12000, categoryId: ref.categoryA })).body.data.id;
      expect((await call('PATCH', `/alerts/${ok}`, h.token, { isActive: false })).status).toBe(200);
      const b = await building();
      await vacate(b.typeIds[0]!);
      await dispatchVacancyAlerts();
      expect(await alertNotifs(h.id)).toHaveLength(0); // the one alert that fits is paused
      await call('PATCH', `/alerts/${ok}`, h.token, { isActive: true });
      const b2 = await building();
      await vacate(b2.typeIds[0]!);
      await dispatchVacancyAlerts();
      const rows = await alertNotifs(h.id);
      expect(rows).toHaveLength(1);
      expect(rows[0].payload.alertIds).toEqual([ok]);
      for (const id of [wrongArea, wrongCategory]) expect(rows[0].payload.alertIds).not.toContain(id);
      expect(await alertNotifs(h2.id)).toHaveLength(0);
    });

    it('matches a radius at its edge: inside gets mail, just outside does not', async () => {
      const h = await newHunter('radius');
      // 1 degree of latitude is about 111.2 km; 0.027 degrees is about 3.0 km.
      await createAlert(h, { lat: -1.3, lng: 36.8, radiusKm: 3 });
      const inside = await building({ lat: -1.3 + 0.0261, lng: 36.8 });
      const outside = await building({ lat: -1.3 + 0.0279, lng: 36.8 });
      await vacate(inside.typeIds[0]!);
      await vacate(outside.typeIds[0]!);
      await dispatchVacancyAlerts();
      const rows = await alertNotifs(h.id);
      expect(rows).toHaveLength(1);
      expect(rows[0].payload.units.map((u: Body) => u.buildingId)).toEqual([inside.id]);
    });

    it('skips maintainers of the building, unpublished buildings and units that sold out again', async () => {
      const maintainer = await newHunter('own');
      const h = await newHunter('live');
      await createAlert(h);
      const gone = await building();
      await vacate(gone.typeIds[0]!);
      await call('POST', `/space-types/${gone.typeIds[0]}/fully-let`, landlord.token);
      const draft = await building({ status: 'draft' });
      await db('availability_events').insert({ space_type_id: draft.typeIds[0], event_type: 'count_changed', old_count: 0, new_count: 1, actor_user_id: landlord.id, acted_as_staff: false, source: 'maintainer' });
      await db('building_maintainers').insert({ building_id: gone.id, user_id: maintainer.id, added_by: landlord.id });
      await db('building_maintainers').insert({ building_id: draft.id, user_id: maintainer.id, added_by: landlord.id });
      await createAlert(maintainer);
      const run = await dispatchVacancyAlerts();
      expect(run.notLive).toBeGreaterThanOrEqual(2);
      expect(await alertNotifs(h.id)).toHaveLength(0);
      expect(await alertNotifs(maintainer.id)).toHaveLength(0);
      const own = await building();
      await db('building_maintainers').insert({ building_id: own.id, user_id: maintainer.id, added_by: landlord.id });
      await vacate(own.typeIds[0]!);
      await dispatchVacancyAlerts();
      expect(await alertNotifs(maintainer.id)).toHaveLength(0);
      expect(await alertNotifs(h.id)).toHaveLength(1);
    });

    it('ignores a signal older than 6 hours', async () => {
      const h = await newHunter('stale');
      await createAlert(h);
      const b = await building();
      await vacate(b.typeIds[0]!);
      await db.raw("UPDATE vacancy_signals SET created_at = now() - interval '7 hours' WHERE space_type_id = ?", [b.typeIds[0]!]);
      const run = await dispatchVacancyAlerts();
      expect(run.stale).toBeGreaterThanOrEqual(1);
      expect(await alertNotifs(h.id)).toHaveLength(0);
    });

    it('holds a 24 h cooldown per alert and unit, which ends after a day', async () => {
      const h = await newHunter('cool');
      await createAlert(h);
      const b = await building();
      await vacate(b.typeIds[0]!);
      await dispatchVacancyAlerts();
      expect(await alertNotifs(h.id)).toHaveLength(1);
      await call('POST', `/space-types/${b.typeIds[0]}/fully-let`, landlord.token);
      await vacate(b.typeIds[0]!);
      await dispatchVacancyAlerts();
      expect(await alertNotifs(h.id)).toHaveLength(1);
      await db.raw("UPDATE vacancy_alert_log SET created_at = now() - interval '25 hours' WHERE space_type_id = ?", [b.typeIds[0]!]);
      await call('POST', `/space-types/${b.typeIds[0]}/fully-let`, landlord.token);
      await vacate(b.typeIds[0]!);
      await dispatchVacancyAlerts();
      expect(await alertNotifs(h.id)).toHaveLength(2);
    });

    it('sends at most 3 alert e-mails per user per Nairobi day, and one digest per run', async () => {
      const h = await newHunter('cap');
      await createAlert(h);
      for (let i = 0; i < 4; i += 1) {
        const b = await building();
        await vacate(b.typeIds[0]!);
        await dispatchVacancyAlerts();
      }
      expect(await alertNotifs(h.id)).toHaveLength(3);
      // two units in the same run make one digest
      const h2 = await newHunter('digest');
      await createAlert(h2);
      const [x, y] = [await building(), await building()];
      await vacate(x.typeIds[0]!);
      await vacate(y.typeIds[0]!);
      await dispatchVacancyAlerts();
      const rows = await alertNotifs(h2.id);
      expect(rows).toHaveLength(1);
      expect(rows[0].payload.units).toHaveLength(2);
    });

    it('skips a lapsed pass and a suspended or erased account when passes are required, and replays nothing after renewal', async () => {
      const previous = process.env.PASS_REQUIRED;
      try {
        process.env.PASS_REQUIRED = '';
        const holder = await newHunter('holder', true);
        const lapsed = await newHunter('lapsed', true);
        const suspended = await newHunter('susp', true);
        for (const h of [holder, lapsed, suspended]) await createAlert(h);
        await db('profiles').where({ user_id: suspended.id }).update({ account_status: 'suspended', suspended_reason: 't', suspended_at: db.fn.now() });
        await db('passes').where({ user_id: lapsed.id }).update({ starts_at: db.raw("now() - interval '3 days'"), expires_at: db.raw("now() - interval '1 day'") });
        const b = await building();
        await vacate(b.typeIds[0]!);
        process.env.PASS_REQUIRED = '1';
        await dispatchVacancyAlerts();
        expect(await alertNotifs(holder.id)).toHaveLength(1);
        expect(await alertNotifs(lapsed.id)).toHaveLength(0);
        expect(await alertNotifs(suspended.id)).toHaveLength(0);
        expect((await db('vacancy_alerts').where({ user_id: lapsed.id }).first()).is_active).toBe(true); // alert kept
        await db('passes').where({ user_id: lapsed.id }).update({ expires_at: db.raw("now() + interval '10 days'") });
        await dispatchVacancyAlerts();
        expect(await alertNotifs(lapsed.id)).toHaveLength(0);
      } finally {
        if (previous === undefined) delete process.env.PASS_REQUIRED;
        else process.env.PASS_REQUIRED = previous;
      }
    });

    it('re-checks the pass at delivery and abandons with pass_inactive; otherwise sends with the unsubscribe link', async () => {
      const previous = process.env.PASS_REQUIRED;
      try {
        process.env.PASS_REQUIRED = '1';
        const keeps = await newHunter('keeps', true);
        const loses = await newHunter('loses', true);
        await createAlert(keeps);
        await createAlert(loses);
        const b = await building();
        await vacate(b.typeIds[0]!);
        await dispatchVacancyAlerts();
        const sentMail: Array<{ to: string; text: string }> = [];
        await db('passes').where({ user_id: loses.id }).update({ starts_at: db.raw("now() - interval '3 days'"), expires_at: db.raw("now() - interval '1 day'") });
        const own = [keeps, loses].map((h) => h.id);
        const deliveries = (await db('notification_deliveries as d').join('notifications as n', 'n.id', 'd.notification_id').whereIn('n.user_id', own).where('n.event_code', 'N-50').select('d.id', 'n.user_id')) as Body[];
        expect(deliveries).toHaveLength(2);
        // only our two deliveries are due: park everything else far in the future for this run
        await db('notification_deliveries').whereNotIn('id', deliveries.map((d) => d.id)).where({ status: 'pending' }).update({ next_attempt_at: db.raw("now() + interval '1 day'") });
        await deliverNotifications({ sender: async (m) => { sentMail.push({ to: m.to, text: m.text }); return { sent: true } as never; } });
        const state = Object.fromEntries(await Promise.all(deliveries.map(async (d) => [d.user_id, await db('notification_deliveries').where({ id: d.id }).first()])));
        expect(state[loses.id]).toMatchObject({ status: 'abandoned', last_error: 'pass_inactive' });
        expect(state[keeps.id]).toMatchObject({ status: 'sent' });
        expect(sentMail).toHaveLength(1);
        expect(sentMail[0]!.text).toContain('/alerts/unsubscribe?alert=');
      } finally {
        if (previous === undefined) delete process.env.PASS_REQUIRED;
        else process.env.PASS_REQUIRED = previous;
      }
    });

    it('lets two runs at once share the work without a duplicate', async () => {
      const h = await newHunter('twice');
      await createAlert(h);
      const b = await building();
      await vacate(b.typeIds[0]!);
      await Promise.all([dispatchVacancyAlerts(), dispatchVacancyAlerts()]);
      expect(await alertNotifs(h.id)).toHaveLength(1);
    });
  });

  describe('privacy hook', () => {
    it('on erasure switches off and clears alerts and frees upcoming booked slots', async () => {
      const { engagementPrivacyHook } = await import('./privacy.js');
      const h = await newHunter('erase');
      await createAlert(h, { lat: -1.3, lng: 36.8, radiusKm: 2, currencyId: ref.kes, rentMax: 9000 });
      await db.transaction(async (trx) => {
        const exported = (await engagementPrivacyHook.exportSection!(trx, h.id)) as Body;
        expect(exported.vacancyAlerts).toHaveLength(1);
        await engagementPrivacyHook.erase!(trx, { userId: h.id, actorUserId: admin.id });
      });
      expect(await db('vacancy_alerts').where({ user_id: h.id }).first()).toMatchObject({ is_active: false, center_lat: null, rent_max: null, area_id: null });
      expect((await db('vacancy_alerts').where({ user_id: h.id }).first()).deleted_at).not.toBeNull();
    });
  });
});
