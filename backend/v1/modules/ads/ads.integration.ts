import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import type { Server } from 'node:http';
import { createApp } from '../../../app.js';
import db from '../../db/knex.js';
import { mailTestAddress } from '../../lib/mail-test-address.js';
import { JPEG_BYTES, PNG_BYTES } from '../files/fake-cloudinary.js';
import { call, makeArea, referenceData, register, seedBuilding, startApp, stopApp, type Account, type Body } from '../search/search-fixtures.js';
import { applyFeaturedProviders, pickFeaturedBuildings } from './featured.js';
import { nairobiToday } from './metrics.js';
import { expireAds } from './expire.js';

beforeAll(startApp);
afterAll(stopApp);

let tag = 0;
const email = (name: string) => mailTestAddress(`ad-${name}-${Date.now()}-${(tag += 1)}`);
const day = (offset: number, from = new Date()) => new Date(from.getTime() + offset * 86_400_000).toISOString().slice(0, 10);

describe('banners, featured placements and metrics (PostgreSQL integration)', () => {
  let landlord: Account;
  let admin: Account;
  let hunter: Account;
  let ref: Awaited<ReturnType<typeof referenceData>>;
  let areaA: string;
  let areaB: string;
  let today: string;
  let slots: Record<string, string>;
  let categoryId: string;

  beforeAll(async () => {
    landlord = await register(email('landlord'), 'landlord', `+2547${String(Date.now()).slice(-8)}`);
    hunter = await register(email('hunter'), 'client');
    const login = await call('POST', '/auth/login', null, { email: 'admin@khunt.local', password: 'password' });
    admin = { id: login.body.data.user.id, token: login.body.data.tokens.accessToken };
    ref = await referenceData();
    areaA = await makeArea('Ads area A');
    areaB = await makeArea('Ads area B', -1.9, 37.4);
    today = await nairobiToday();
    slots = Object.fromEntries((await db('banner_slots').select('id', 'code')).map((s: Body) => [s.code, s.id]));
    categoryId = (await db('service_categories').first('id')).id;
  });

  const building = (area = areaA, status: 'published' | 'draft' = 'published') =>
    seedBuilding({ areaId: area, listerId: landlord.id, status, types: [{ categoryId: ref.categoryA, currencyId: ref.kes, vacant: 1, rentAmount: 9000 }] });
  const post = (path: string, body?: unknown, token = admin.token) => call('POST', path, token, body ?? {});
  const makeImage = async () => (await db('files').insert({ public_id: `test/ad-${Date.now()}-${(tag += 1)}`, resource_type: 'image', delivery_type: 'upload', format: 'jpg', original_name: 'b.jpg', mime_type: 'image/jpeg', size_bytes: 10, visibility: 'public', uploaded_by: admin.id }).returning('id'))[0].id as string;
  const campaign = async (slot: string, extra: Record<string, unknown> = {}, activate = true) => {
    const res = await post('/admin/ads/campaigns', {
      slotId: slots[slot], advertiserName: `Acme ${(tag += 1)}`, imageFileId: await makeImage(), destinationUrl: 'https://acme.example/landing', startsOn: day(-1), endsOn: day(30), monthlyPriceKes: 5000, ...extra,
    });
    expect(res.status).toBe(201);
    if (activate) expect((await post(`/admin/ads/campaigns/${res.body.data.id}/activate`)).status).toBe(200);
    return res.body.data.id as string;
  };
  const metric = async (col: string, id: string) => (await db('ad_daily_metrics').where({ [col]: id, metric_date: today }).first()) ?? { impressions: 0, clicks: 0, phone_taps: 0 };
  const placement = async (b: { id: string }, area = areaA, extra: Record<string, unknown> = {}, activate = true) => {
    const res = await post('/admin/ads/placements', { buildingId: b.id, areaId: area, startsOn: day(-1), endsOn: day(60), ...extra });
    expect(res.status).toBe(201);
    if (activate) expect((await post(`/admin/ads/placements/${res.body.data.id}/activate`)).status).toBe(200);
    return res.body.data.id as string;
  };
  /** The caller's own search run restricted to ids: here, simply the buildings with a name filter. */
  const matcher = (filter = '') => async (ids: string[]) =>
    (await db('buildings').whereIn('id', ids).where('name', 'ilike', `%${filter}%`).select('id', 'name')) as Array<{ id: string; name: string }>;

  describe('admin access, slots and images', () => {
    it('is Admin only', async () => {
      for (const [m, p] of [['GET', '/admin/ads/slots'], ['GET', '/admin/ads/campaigns'], ['GET', '/admin/ads/report?type=campaign'], ['POST', '/admin/ads/images']] as const) {
        expect((await call(m, p, null)).status).toBe(401);
        expect((await call(m, p, hunter.token)).status).toBe(403);
      }
    });

    it('lists and edits slot prices and switches', async () => {
      const list = await call('GET', '/admin/ads/slots', admin.token);
      expect(list.body.data.map((s: Body) => [s.code, s.listPriceKes])).toEqual(expect.arrayContaining([['home_top', 5000], ['search_inline', 3500], ['building_detail', 2500]]));
      const id = slots.building_detail!;
      const res = await call('PATCH', `/admin/ads/slots/${id}`, admin.token, { listPriceKes: 2600 });
      expect(res.body.data.listPriceKes).toBe(2600);
      await call('PATCH', `/admin/ads/slots/${id}`, admin.token, { listPriceKes: 2500 });
      expect((await call('PATCH', `/admin/ads/slots/${id}`, admin.token, {})).status).toBe(400);
      expect((await call('PATCH', `/admin/ads/slots/${id}`, admin.token, { listPriceKes: -5 })).status).toBe(400);
      expect(await db('audit_log').where({ object_id: id, action: 'ad.slot.update' })).toHaveLength(2);
    });

    it('uploads a banner image: type against the bytes, public file row, Admin only', async () => {
      const app = createApp();
      let server!: Server;
      await new Promise<void>((resolve) => {
        server = app.listen(0, '127.0.0.1', () => resolve());
      });
      const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
      const send = (token: string, bytes: Buffer, type: string) =>
        fetch(`${base}/admin/ads/images`, { method: 'POST', headers: { 'api-v': 'v1', authorization: `Bearer ${token}`, 'content-type': type, 'x-file-name': 'b.jpg' }, body: new Blob([new Uint8Array(bytes)]) });
      try {
        const ok = await send(admin.token, JPEG_BYTES, 'image/jpeg');
        expect(ok.status).toBe(201);
        const body = (await ok.json()) as Body;
        expect(body.data).toMatchObject({ widthPx: 640, heightPx: 480 });
        expect(await db('files').where({ id: body.data.fileId }).first()).toMatchObject({ visibility: 'public', mime_type: 'image/jpeg', uploaded_by: admin.id });
        expect((await send(admin.token, PNG_BYTES, 'image/jpeg')).status).toBe(415); // bytes are a PNG
        expect((await send(admin.token, JPEG_BYTES, 'text/html')).status).toBe(415);
        expect((await send(hunter.token, JPEG_BYTES, 'image/jpeg')).status).toBe(403);
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    });
  });

  describe('banner campaigns', () => {
    it('walks draft, activate, edit rules, pause, resume, end, with reasons, audit and errors', async () => {
      const created = await post('/admin/ads/campaigns', { slotId: slots.home_top, advertiserName: 'Lifecycle Ltd' });
      expect(created.body.data).toMatchObject({ status: 'draft', language: 'any', monthlyPriceKes: 0 });
      const id = created.body.data.id as string;
      const incomplete = await post(`/admin/ads/campaigns/${id}/activate`);
      expect(incomplete.status).toBe(400);
      expect(incomplete.body.code).toBe('AD_INCOMPLETE');
      expect((await post('/admin/ads/campaigns', { slotId: slots.home_top, advertiserName: 'x', destinationUrl: 'http://insecure.example' })).status).toBe(400);
      expect((await post('/admin/ads/campaigns', { slotId: '019363c8-1234-7000-8000-00000000cccc', advertiserName: 'x' })).body.code).toBe('UNKNOWN_SLOT');
      expect((await post('/admin/ads/campaigns', { slotId: slots.home_top, advertiserName: 'x', imageFileId: '019363c8-1234-7000-8000-00000000dddd' })).body.code).toBe('UNKNOWN_IMAGE');

      const done = await call('PATCH', `/admin/ads/campaigns/${id}`, admin.token, { imageFileId: await makeImage(), destinationUrl: 'https://lifecycle.example', startsOn: day(0), endsOn: day(10), billingReference: 'INV-1' });
      expect(done.status).toBe(200);
      expect((await post(`/admin/ads/campaigns/${id}/activate`)).body.data.status).toBe('active');
      expect((await post(`/admin/ads/campaigns/${id}/activate`)).body.code).toBe('AD_STATE');
      expect((await call('PATCH', `/admin/ads/campaigns/${id}`, admin.token, { advertiserName: 'Renamed' })).body.code).toBe('AD_NOT_EDITABLE');
      const renewed = await call('PATCH', `/admin/ads/campaigns/${id}`, admin.token, { endsOn: day(40), billingReference: 'INV-2' }); // a renewal
      expect(renewed.body.data.endsOn).toBe(day(40));
      const audit = await db('audit_log').where({ object_id: id, action: 'ad.campaign.update' }).orderBy('created_at', 'desc').first();
      expect(audit.changes).toMatchObject({ endsOn: day(40), previousEndsOn: day(10) });
      expect(JSON.stringify(audit.changes)).not.toContain('INV-2'); // billing text stays out of the audit values

      expect((await post(`/admin/ads/campaigns/${id}/pause`)).body.code).toBe('REASON_REQUIRED');
      expect((await post(`/admin/ads/campaigns/${id}/pause`, { reason: 'Invoice unpaid' })).body.data.status).toBe('paused');
      expect((await call('PATCH', `/admin/ads/campaigns/${id}`, admin.token, { advertiserName: 'Renamed while paused' })).status).toBe(200);
      expect((await post(`/admin/ads/campaigns/${id}/resume`)).body.data.status).toBe('active');
      expect((await post(`/admin/ads/campaigns/${id}/end`, {})).body.code).toBe('REASON_REQUIRED');
      expect((await post(`/admin/ads/campaigns/${id}/end`, { reason: 'Advertiser left' })).body.data.status).toBe('ended');
      expect((await call('PATCH', `/admin/ads/campaigns/${id}`, admin.token, { notes: 'x' })).body.code).toBe('AD_NOT_EDITABLE');
      expect((await post(`/admin/ads/campaigns/${id}/resume`)).body.code).toBe('AD_STATE');
      const actions = (await db('audit_log').where({ object_id: id }).whereLike('action', 'ad.campaign.%').select('action')).map((r: Body) => r.action);
      expect(actions).toEqual(expect.arrayContaining(['ad.campaign.create', 'ad.campaign.update', 'ad.campaign.activate', 'ad.campaign.pause', 'ad.campaign.resume', 'ad.campaign.end']));
      expect((await call('GET', '/admin/ads/campaigns?status=ended', admin.token)).body.data.items.some((c: Body) => c.id === id)).toBe(true);
      expect((await call('GET', '/admin/ads/campaigns?status=nope', admin.token)).status).toBe(400);
    });

    it('serves one banner at a time, rotating evenly, by language and date, with sponsored label and no caching', async () => {
      await db('ad_campaigns').where({ slot_id: slots.search_inline }).update({ status: 'ended', status_reason: 'test cleanup' });
      expect((await call('GET', '/ads/banners?slot=nope', null)).body.code).toBe('UNKNOWN_SLOT');
      expect((await call('GET', '/ads/banners', null)).status).toBe(400);
      expect((await call('GET', '/ads/banners?slot=search_inline', null)).body.data).toEqual({ banner: null });

      const a = await campaign('search_inline');
      const b = await campaign('search_inline');
      const sw = await campaign('search_inline', { language: 'sw' });
      await campaign('search_inline', { startsOn: day(5), endsOn: day(20) }, false); // draft, never served
      const future = await campaign('search_inline', { startsOn: day(0), endsOn: day(20) });
      await db('ad_campaigns').where({ id: future }).update({ starts_on: day(3) }); // active but not started yet
      const served: string[] = [];
      let last: Response | null = null;
      for (let i = 0; i < 4; i += 1) {
        const res = await call('GET', '/ads/banners?slot=search_inline&language=en', null);
        served.push(res.body.data.banner.id);
        expect(res.body.data.banner).toMatchObject({ label: 'sponsored', width: 728, height: 180 });
        expect(res.body.data.banner.image).toContain('https://fake.test/');
        last = res as never;
      }
      expect(last).not.toBeNull();
      expect(new Set(served)).toEqual(new Set([a, b])); // sw-only, draft and future never served to English
      expect(served.filter((s) => s === a)).toHaveLength(2);
      expect((await metric('campaign_id', a)).impressions).toBe(2);
      expect((await metric('campaign_id', sw)).impressions).toBe(0);
      const swServed = new Set<string>();
      for (let i = 0; i < 3; i += 1) swServed.add((await call('GET', '/ads/banners?slot=search_inline&language=sw', null)).body.data.banner.id);
      expect(swServed.has(sw)).toBe(true);
      await db('banner_slots').where({ id: slots.search_inline }).update({ is_active: false });
      expect((await call('GET', '/ads/banners?slot=search_inline', null)).body.data).toEqual({ banner: null });
      await db('banner_slots').where({ id: slots.search_inline }).update({ is_active: true });
    });

    it('counts concurrent impressions without losing any', async () => {
      await db('ad_campaigns').where({ slot_id: slots.home_top }).update({ status: 'ended', status_reason: 'test cleanup' });
      const only = await campaign('home_top');
      await Promise.all(Array.from({ length: 25 }, () => call('GET', '/ads/banners?slot=home_top', null)));
      expect((await metric('campaign_id', only)).impressions).toBe(25);
    });

    it('redirects a click with no-referrer and no-store, counts it, and refuses a campaign that is not showing', async () => {
      const id = await campaign('building_detail', { destinationUrl: 'https://click.example/x?y=1' });
      const res = await fetch(`${(await clickBase())}/ads/banners/${id}/click`, { redirect: 'manual', headers: { 'api-v': 'v1' } });
      expect(res.status).toBe(302);
      expect(res.headers.get('location')).toBe('https://click.example/x?y=1');
      expect(res.headers.get('referrer-policy')).toBe('no-referrer');
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect((await metric('campaign_id', id)).clicks).toBe(1);
      await post(`/admin/ads/campaigns/${id}/pause`, { reason: 'x' });
      const gone = await fetch(`${(await clickBase())}/ads/banners/${id}/click`, { redirect: 'manual', headers: { 'api-v': 'v1' } });
      expect(gone.status).toBe(404);
      expect((await metric('campaign_id', id)).clicks).toBe(1);
    });
  });

  // The shared app of startApp has no exposed base URL, so redirects (which `call` would follow or hide) go through a second server.
  let clickServer: Server | null = null;
  let clickUrl = '';
  async function clickBase(): Promise<string> {
    if (!clickServer) {
      clickServer = createApp().listen(0, '127.0.0.1');
      await new Promise((r) => clickServer!.once('listening', r));
      clickUrl = `http://127.0.0.1:${(clickServer.address() as { port: number }).port}`;
    }
    return clickUrl;
  }
  afterAll(async () => {
    if (clickServer) await new Promise<void>((r) => clickServer!.close(() => r()));
  });

  describe('featured placements', () => {
    it('creates with area and price rules, and activates only a published building without an overlap', async () => {
      const b = await building();
      expect((await post('/admin/ads/placements', { buildingId: b.id, areaId: areaB })).status).toBe(422);
      expect((await post('/admin/ads/placements', { buildingId: b.id, areaId: areaB })).body.code).toBe('PLACEMENT_AREA_MISMATCH');
      expect((await post('/admin/ads/placements', { buildingId: b.id, providerId: b.id, areaId: areaA })).status).toBe(400);
      expect((await post('/admin/ads/placements', { buildingId: '019363c8-1234-7000-8000-00000000eeee', areaId: areaA })).body.code).toBe('BUILDING_NOT_FOUND');
      const draftId = (await post('/admin/ads/placements', { buildingId: b.id, areaId: areaA })).body.data;
      expect(draftId).toMatchObject({ status: 'draft', priceKesPerMonth: 1500, freeUntil: null });
      expect((await post(`/admin/ads/placements/${draftId.id}/activate`)).body.code).toBe('AD_INCOMPLETE');
      const list = await call('GET', '/admin/ads/placements', admin.token);
      expect(list.body.data.defaults).toEqual({ priceBuildingKes: 1500, priceProviderKes: 1000, freeMonths: 3 });

      const free = await post('/admin/ads/placements', { buildingId: b.id, areaId: areaA, startsOn: day(0), endsOn: day(90), freeUntil: day(90), priceKesPerMonth: 0, billingReference: 'MPESA-XYZ' });
      expect(free.body.data).toMatchObject({ freeUntil: day(90), priceKesPerMonth: 0, billingReference: 'MPESA-XYZ' });
      await post(`/admin/ads/placements/${free.body.data.id}/activate`);
      // second one overlapping the first (draft -> activate) is refused; a later, separate window is fine
      const clash = await post('/admin/ads/placements', { buildingId: b.id, areaId: areaA, startsOn: day(10), endsOn: day(20) });
      const refused = await post(`/admin/ads/placements/${clash.body.data.id}/activate`);
      expect(refused.status).toBe(409);
      expect(refused.body.code).toBe('PLACEMENT_OVERLAP');
      await call('PATCH', `/admin/ads/placements/${clash.body.data.id}`, admin.token, { startsOn: day(100), endsOn: day(120) });
      expect((await post(`/admin/ads/placements/${clash.body.data.id}/activate`)).status).toBe(200);
      expect((await call('PATCH', `/admin/ads/placements/${free.body.data.id}`, admin.token, { areaId: areaB })).body.code).toBe('AD_NOT_EDITABLE');
      expect((await call('PATCH', `/admin/ads/placements/${free.body.data.id}`, admin.token, { buildingId: b.id })).status).toBe(400);
      // extending an active placement into the next one is refused too
      expect((await call('PATCH', `/admin/ads/placements/${free.body.data.id}`, admin.token, { endsOn: day(110) })).body.code).toBe('PLACEMENT_OVERLAP');

      const unpublished = await building(areaA, 'draft');
      const p = await post('/admin/ads/placements', { buildingId: unpublished.id, areaId: areaA, startsOn: day(0), endsOn: day(30) });
      expect(p.status).toBe(201); // a draft may be prepared for a building that is not yet published
      expect((await post(`/admin/ads/placements/${p.body.data.id}/activate`)).body.code).toBe('BUILDING_NOT_PUBLISHED');
      expect((await post(`/admin/ads/placements/${free.body.data.id}/end`, { reason: 'Moved' })).body.data.status).toBe('ended');
    });

    it('manages providers: add-only areas, activation needs areas and dates, featured provider needs a served area', async () => {
      const created = await post('/admin/ads/providers', { name: 'Fix It Plumbers', categoryId, phone: '+254711000111', languages: ['en', 'sw'], areaIds: [areaA] });
      expect(created.body.data).toMatchObject({ status: 'draft', areaIds: [areaA], languages: ['en', 'sw'] });
      const id = created.body.data.id as string;
      expect((await post('/admin/ads/providers', { name: 'Bad', categoryId, phone: '0711' })).status).toBe(400);
      expect((await post(`/admin/ads/providers/${id}/activate`)).body.code).toBe('AD_INCOMPLETE');
      const set = await call('PATCH', `/admin/ads/providers/${id}`, admin.token, { startsOn: day(0), endsOn: day(60), areaIds: [areaB] });
      expect(set.body.data.areaIds.sort()).toEqual([areaA, areaB].sort()); // areas are only ever added
      expect((await post(`/admin/ads/providers/${id}/activate`)).body.data.status).toBe('active');
      expect((await call('PATCH', `/admin/ads/providers/${id}`, admin.token, { name: 'Renamed' })).body.code).toBe('AD_NOT_EDITABLE');
      expect((await call('PATCH', `/admin/ads/providers/${id}`, admin.token, { description: 'Fast and tidy' })).status).toBe(200);
      const other = await makeArea('Ads area C', -2.5, 38.1);
      expect((await post('/admin/ads/placements', { providerId: id, areaId: other })).body.code).toBe('PLACEMENT_AREA_MISMATCH');
      const pid = await post('/admin/ads/placements', { providerId: id, areaId: areaA, startsOn: day(0), endsOn: day(30) });
      expect(pid.body.data).toMatchObject({ priceKesPerMonth: 1000, providerName: 'Fix It Plumbers' });
      expect((await post(`/admin/ads/placements/${pid.body.data.id}/activate`)).status).toBe(200);
      expect((await call('GET', `/admin/ads/providers?area=${areaB}`, admin.token)).body.data.items.some((p: Body) => p.id === id)).toBe(true);
    });
  });

  describe('functions for search and the services page', () => {
    it('picks at most three featured buildings that match the caller\'s filters, fewest impressions first, and counts impressions', async () => {
      const area = await makeArea('Ads picker area', -3.1, 39.1);
      const names = ['Alpha Court', 'Beta Court', 'Gamma Court', 'Delta Court', 'Alpha Tower'];
      const bs: Array<{ id: string }> = [];
      for (const [i, name] of names.entries()) {
        const b = await building(area);
        await db('buildings').where({ id: b.id }).update({ name });
        bs.push(b);
        await placement(b, area, { startsOn: day(-1), endsOn: day(60 + i) });
      }
      const first = await pickFeaturedBuildings({ areaId: area, matchBuildings: matcher() });
      expect(first).toHaveLength(3);
      expect(first.every((c) => c.label === 'featured')).toBe(true);
      const second = await pickFeaturedBuildings({ areaId: area, matchBuildings: matcher() });
      expect(second.map((c) => c.id).sort()).not.toEqual(first.map((c) => c.id).sort()); // the ones shown least come next
      const counts = (await db('ad_daily_metrics as m').join('featured_placements as p', 'p.id', 'm.placement_id').where('p.area_id', area).select('m.impressions')).map((r: Body) => r.impressions);
      expect(counts.reduce((a: number, b: number) => a + b, 0)).toBe(6);

      const filtered = await pickFeaturedBuildings({ areaId: area, matchBuildings: matcher('Alpha') });
      expect(filtered.map((c) => c.name).sort()).toEqual(['Alpha Court', 'Alpha Tower']); // never one that fails the filter
      expect(await pickFeaturedBuildings({ areaId: areaB, matchBuildings: matcher() })).toEqual([]); // another area's placements do not appear
      expect((await pickFeaturedBuildings({ areaId: null, matchBuildings: matcher('Gamma') })).map((c) => c.name)).toEqual(['Gamma Court']); // radius search: any area

      // a building that is no longer published, or whose placement ran out or was paused, disappears at once
      await db('buildings').where({ id: bs[0]!.id }).update({ status: 'suspended', suspended_from: 'published', suspended_reason: 'test', suspended_at: db.fn.now() }).catch(async () => {
        await db('buildings').where({ id: bs[0]!.id }).update({ status: 'draft' });
      });
      await db('featured_placements').where({ building_id: bs[1]!.id }).update({ ends_on: day(-1) });
      await db('featured_placements').where({ building_id: bs[2]!.id }).update({ status: 'paused' });
      const rest = await pickFeaturedBuildings({ areaId: area, matchBuildings: matcher() });
      expect(rest.map((c) => c.name).sort()).toEqual(['Alpha Tower', 'Delta Court']);
    });

    it('leaves search results untouched: items, total and order are the same with and without placements', async () => {
      const area = await makeArea('Ads invariance area', -4.1, 40.1);
      const built = [];
      for (let i = 0; i < 3; i += 1) built.push(await building(area));
      const run = async () => (await call('GET', `/search/buildings?areaId=${area}`, hunter.token)).body.data;
      const before = await run();
      await placement(built[0]!, area);
      await pickFeaturedBuildings({ areaId: area, matchBuildings: matcher() });
      const after = await run();
      expect(after.items.map((i: Body) => i.id)).toEqual(before.items.map((i: Body) => i.id));
      expect(after.total).toBe(before.total);
      expect(after.nextCursor).toBe(before.nextCursor);
    });

    it('marks, labels and orders featured providers for the services page, by area', async () => {
      const area = await makeArea('Ads services area', -5.1, 41.1);
      const mk = async (name: string, featured: boolean) => {
        const id = (await post('/admin/ads/providers', { name, categoryId, phone: '+254722000222', areaIds: [area], startsOn: day(-1), endsOn: day(60) })).body.data.id as string;
        await post(`/admin/ads/providers/${id}/activate`);
        if (featured) await post(`/admin/ads/placements/${(await post('/admin/ads/placements', { providerId: id, areaId: area, startsOn: day(-1), endsOn: day(30) })).body.data.id}/activate`);
        return id;
      };
      const free1 = await mk('Free One', false);
      const star = await mk('Star Provider', true);
      const free2 = await mk('Free Two', false);
      const list = [free1, star, free2].map((id) => ({ id, category: 'plumbers' }));
      const out = await applyFeaturedProviders(list, { areaId: area, categoryOf: (p) => p.category });
      expect(out.map((p) => p.id)).toEqual([star, free1, free2]);
      expect(out.map((p) => p.label)).toEqual(['featured', null, null]);
      const elsewhere = await applyFeaturedProviders(list, { areaId: areaB, categoryOf: (p) => p.category });
      expect(elsewhere.map((p) => p.id)).toEqual([free1, star, free2]);
      expect(elsewhere.every((p) => !p.featured)).toBe(true);
      const placementId = (await db('featured_placements').where({ provider_id: star }).first()).id;
      expect((await metric('placement_id', placementId)).impressions).toBe(1);
    });
  });

  describe('events and reports', () => {
    it('counts featured clicks and provider phone taps, and 404s when nothing is featured', async () => {
      const area = await makeArea('Ads events area', -6.1, 42.1);
      const b = await building(area);
      const pid = await placement(b, area);
      expect((await call('POST', '/ads/events', null, { kind: 'click', type: 'featured_building', id: b.id })).status).toBe(204);
      expect((await call('POST', '/ads/events', null, { kind: 'phone_tap', type: 'featured_building', id: b.id })).status).toBe(204);
      expect(await metric('placement_id', pid)).toMatchObject({ clicks: 1, phone_taps: 1 });
      const providerId = (await post('/admin/ads/providers', { name: 'Tap Provider', categoryId, phone: '+254733000333', areaIds: [area], startsOn: day(-1), endsOn: day(30) })).body.data.id as string;
      await post(`/admin/ads/providers/${providerId}/activate`);
      const ppid = (await post('/admin/ads/placements', { providerId, areaId: area, startsOn: day(-1), endsOn: day(30) })).body.data.id as string;
      await post(`/admin/ads/placements/${ppid}/activate`);
      expect((await call('POST', '/ads/events', null, { kind: 'phone_tap', type: 'featured_provider', id: providerId })).status).toBe(204);
      expect((await metric('placement_id', ppid)).phone_taps).toBe(1);
      expect((await metric('provider_id', providerId)).phone_taps).toBe(1);
      expect((await call('POST', '/ads/events', null, { kind: 'click', type: 'featured_building', id: (await building()).id })).status).toBe(404);
      expect((await call('POST', '/ads/events', null, { kind: 'view', type: 'featured_building', id: b.id })).status).toBe(400);
    });

    it('reports per subject and as CSV, with zeros when there is no activity, and refuses bad ranges', async () => {
      const id = await campaign('building_detail');
      const quiet = await call('GET', `/admin/ads/report?type=campaign&id=${id}`, admin.token);
      expect(quiet.body.data.rows).toEqual([expect.objectContaining({ id, impressions: 0, clicks: 0, phoneTaps: 0, ctrPercent: null })]);
      for (let i = 0; i < 4; i += 1) await db.raw(`INSERT INTO ad_daily_metrics (campaign_id, metric_date, impressions, clicks) VALUES (?, ?::date - ?::int, 10, 1)`, [id, today, i]);
      const rep = await call('GET', `/admin/ads/report?type=campaign&id=${id}&from=${day(-1)}&to=${today}`, admin.token);
      expect(rep.body.data.rows[0]).toMatchObject({ impressions: 20, clicks: 2, ctrPercent: 10 });
      expect(rep.body.data.totals).toEqual({ impressions: 20, clicks: 2, phoneTaps: 0 });
      expect((await call('GET', `/admin/ads/report?type=campaign&id=019363c8-1234-7000-8000-00000000ffff`, admin.token)).status).toBe(404);
      expect((await call('GET', '/admin/ads/report?type=campaign&from=2020-01-01', admin.token)).status).toBe(400);
      expect((await call('GET', '/admin/ads/report?type=banner', admin.token)).status).toBe(400);
      const all = await call('GET', '/admin/ads/report?type=placement', admin.token);
      expect(all.body.data.rows.length).toBeGreaterThan(0);

      const csv = await fetch(`${await clickBase()}/admin/ads/report.csv?type=campaign&id=${id}&from=${day(-1)}&to=${today}`, { headers: { 'api-v': 'v1', authorization: `Bearer ${admin.token}` } });
      expect(csv.status).toBe(200);
      expect(csv.headers.get('content-type')).toContain('text/csv');
      const text = await csv.text();
      expect(text.split('\r\n')[0]).toBe('id,name,status,impressions,clicks,phone_taps,ctr_percent');
      expect(text).toContain(`${id},`);
    });
  });

  describe('the nightly job', () => {
    it('ends rows past their end date and warns the Admins once, 7 days ahead', async () => {
      const expired = await campaign('building_detail');
      await db('ad_campaigns').where({ id: expired }).update({ starts_on: day(-10), ends_on: day(-1) });
      const soon = await campaign('building_detail', { advertiserName: 'Ends Soon Ltd' });
      await db('ad_campaigns').where({ id: soon }).update({ ends_on: day(7) });
      const b = await building();
      const pid = await placement(b);
      await db('featured_placements').where({ id: pid }).update({ ends_on: day(-1), starts_on: day(-20) });

      const first = await expireAds();
      expect(first.ended).toBeGreaterThanOrEqual(2);
      expect(first.warned).toBeGreaterThanOrEqual(1);
      expect((await db('ad_campaigns').where({ id: expired }).first()).status).toBe('ended');
      expect((await db('featured_placements').where({ id: pid }).first())).toMatchObject({ status: 'ended', status_reason: 'expired' });
      expect(await db('audit_log').where({ object_id: expired, action: 'ad.campaign.end', actor_type: 'system' })).toHaveLength(1);
      const notes = await db('notifications').where({ user_id: admin.id, event_code: 'N-52' }).whereRaw("payload->>'name' = 'Ends Soon Ltd'");
      expect(notes).toHaveLength(1);
      expect(notes[0].payload).toMatchObject({ subject: 'campaign', endsOn: day(7) });
      const second = await expireAds();
      expect(second.ended).toBe(0);
      expect(second.warned).toBe(0);
      expect((await db('ad_campaigns').where({ id: soon }).first()).status).toBe('active');
    });
  });
});
