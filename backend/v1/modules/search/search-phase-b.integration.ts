import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test';
import db from '../../db/knex.js';
import { resetStorageCache } from '../../lib/storage/index.js';
import { generateUuidV7 } from '../../lib/uuid.js';
import { call, makeArea, referenceData, register, seedBuilding, startApp, stopApp, type Account, type Body } from './search-fixtures.js';

/**
 * Release 2 phase B wiring: featured buildings, ratings, videos and the photo driver in search and the public pages,
 * in the off, free and pass modes. A free viewer's featured cards must carry no vacancy data, and nothing that a
 * placement does may change items, total or cursors.
 */
beforeAll(startApp);
afterAll(async () => {
  delete process.env.PASS_REQUIRED;
  await stopApp();
});

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const VACANCY_KEYS = /vacant|fullyLet|lastConfirmed|confirmedDaysAgo|outdated|latestUpdate|hasVacancy/i;
function assertNoVacancyKeys(json: unknown, path = '$'): void {
  if (Array.isArray(json)) json.forEach((v, i) => assertNoVacancyKeys(v, `${path}[${i}]`));
  else if (typeof json === 'object' && json !== null) {
    for (const [k, v] of Object.entries(json)) {
      if (k === 'access') continue;
      expect(VACANCY_KEYS.test(k), `${path}.${k} leaks vacancy data`).toBe(false);
      assertNoVacancyKeys(v, `${path}.${k}`);
    }
  }
}

let landlord: Account;
let hunter: Account;
let holder: Account;
let adminId: string;
let ref: Awaited<ReturnType<typeof referenceData>>;

beforeAll(async () => {
  landlord = await register('p1pb-landlord@example.com', 'landlord', '+254700320001');
  hunter = await register('p1pb-hunter@example.com', 'client');
  holder = await register('p1pb-holder@example.com', 'client');
  adminId = ((await db('auth_users').where({ email: 'admin@khunt.local' }).first('id')) as { id: string }).id;
  await db('passes').insert({ user_id: holder.id, source: 'admin_grant', granted_by: adminId, starts_at: db.raw("now() - interval '1 day'"), expires_at: db.raw("now() + interval '10 days'") });
  ref = await referenceData();
});

const build = (areaId: string, name: string, vacant: number) =>
  seedBuilding({ areaId, listerId: landlord.id, name, types: [{ categoryId: ref.categoryA, currencyId: ref.kes, rentAmount: 9000, vacant, name: 'Unit' }] });
const place = (b: { id: string }, areaId: string) =>
  db('featured_placements').insert({ building_id: b.id, area_id: areaId, starts_on: day(-1), ends_on: day(30), status: 'active', created_by: adminId });
const search = (query: Record<string, string>, token: string | null) => call('GET', `/search/buildings?${new URLSearchParams(query)}`, token);

describe.each(['off', 'free', 'pass'] as const)('featured buildings in search, mode %s', (mode) => {
  const token = (): string => (mode === 'pass' ? holder.token : hunter.token);
  beforeEach(() => {
    if (mode === 'off') delete process.env.PASS_REQUIRED;
    else process.env.PASS_REQUIRED = '1';
  });

  let areaId: string;
  let listed: { id: string };
  let fullyLet: { id: string };
  beforeAll(async () => {
    areaId = await makeArea(`PB featured ${mode}`);
    listed = await build(areaId, 'Normal One', 2);
    await build(areaId, 'Normal Two', 1);
    fullyLet = await build(areaId, 'Paid Fully Let', 0);
    await place(fullyLet, areaId);
  });

  it('page 1 carries featured[], built like an item for the same viewer; a free viewer gets no vacancy data', async () => {
    const res = await search({ areaId, limit: '1' }, token());
    expect(res.status).toBe(200);
    const featured: Body[] = res.body.data.featured;
    if (mode === 'free') {
      // a free viewer lists every live building, so the fully let placement qualifies, with no vacancy keys
      expect(featured.map((c) => c.id)).toEqual([fullyLet.id]);
      expect(featured[0].label).toBe('featured');
      assertNoVacancyKeys(res.body.data.featured);
    } else {
      // an entitled viewer searches vacant buildings only by default, so a fully let placement never matches
      expect(featured).toEqual([]);
    }
    const second = await search({ areaId, limit: '1', cursor: res.body.data.nextCursor }, token());
    expect(second.body.data.featured).toEqual([]); // page 2 and later: none
  });

  it('a featured building must match every filter', async () => {
    const opts: Record<string, string> = mode === 'free' ? {} : { vacantOnly: 'false' };
    const match = await search({ areaId, ...opts }, token());
    expect(match.body.data.featured.map((c: Body) => c.id)).toEqual([fullyLet.id]);
    expect(match.body.data.featured[0].rating).toEqual({ average: null, count: 0 });
    const miss = await search({ areaId, q: 'Normal', ...opts }, token());
    expect(miss.body.data.featured).toEqual([]);
    const other = await search({ areaId: await makeArea(`PB other ${mode}`), ...opts }, token());
    expect(other.body.data.featured).toEqual([]);
    if (mode === 'free') assertNoVacancyKeys(match.body.data.featured);
    else expect(match.body.data.featured[0]).toMatchObject({ hasVacancy: false });
  });

  it('never changes items, total or nextCursor, and always includes the three-array shape', async () => {
    const withPlacement = await search({ areaId, limit: '1' }, token());
    await db('featured_placements').where({ building_id: fullyLet.id }).update({ status: 'paused' });
    const without = await search({ areaId, limit: '1' }, token());
    await db('featured_placements').where({ building_id: fullyLet.id }).update({ status: 'active' });
    for (const k of ['items', 'total', 'nextCursor']) expect(withPlacement.body.data[k]).toEqual(without.body.data[k]);
    expect(without.body.data.featured).toEqual([]);
    expect(listed.id).toBeString();
  });
});

describe('a free viewer cannot learn vacancies from featured cards (leak by behaviour)', () => {
  it('flipping vacancy counts leaves the whole free search response, featured included, byte-identical', async () => {
    process.env.PASS_REQUIRED = '1';
    const areaId = await makeArea('PB leak');
    const a = await build(areaId, 'Leak A', 2);
    const b = await build(areaId, 'Leak B', 0);
    await build(areaId, 'Leak C', 3);
    await place(b, areaId); // one placement, so the pick is the same on every call
    const snapshot = async () => {
      const out: unknown[] = [];
      const queries: Array<Record<string, string>> = [{}, { sort: 'name' }, { vacantOnly: 'false' }, { currencyId: ref.kes, sort: 'rent_asc' }];
      for (const q of queries) {
        const res = await search({ areaId, limit: '2', ...q }, hunter.token);
        expect(res.status).toBe(200);
        expect(res.body.data.featured.map((c: Body) => c.id)).toEqual([b.id]);
        out.push(res.body);
      }
      return JSON.stringify(out);
    };
    const before = await snapshot();
    expect((await call('PUT', `/space-types/${b.typeIds[0]}/vacant-count`, landlord.token, { vacantCount: 5 })).status).toBe(200);
    expect((await call('POST', `/space-types/${a.typeIds[0]}/fully-let`, landlord.token)).status).toBe(200);
    expect(await snapshot()).toBe(before);
  });
});

describe('ratings on cards and on the building page', () => {
  it('gives every card a rating (null average under 3 reviews) and the building page its distribution', async () => {
    delete process.env.PASS_REQUIRED;
    const areaId = await makeArea('PB ratings');
    const rated = await build(areaId, 'Rated', 1);
    const sparse = await build(areaId, 'Sparse', 1);
    await build(areaId, 'Unrated', 1);
    const review = async (buildingId: string, typeId: string, n: number, rating: number) => {
      const author = await register(`p1pb-rev-${buildingId.slice(-6)}-${n}@example.com`, 'client');
      const [v] = await db('viewing_requests').insert({ space_type_id: typeId, client_id: author.id, requested_for: new Date(Date.now() - 86_400_000), status: 'accepted', responded_by: landlord.id, responded_at: db.fn.now() }).returning('id');
      await db('building_reviews').insert({ building_id: buildingId, author_id: author.id, viewing_request_id: v.id, rating });
    };
    for (const [n, r] of [5, 4, 3].entries()) await review(rated.id, rated.typeIds[0]!, n, r);
    await review(sparse.id, sparse.typeIds[0]!, 0, 5);

    const res = await search({ areaId, sort: 'name' }, hunter.token);
    const by = new Map<string, Body>(res.body.data.items.map((i: Body) => [i.name, i]));
    expect(by.get('Rated')!.rating).toEqual({ average: 4, count: 3 });
    expect(by.get('Sparse')!.rating).toEqual({ average: null, count: 1 });
    expect(by.get('Unrated')!.rating).toEqual({ average: null, count: 0 });

    const page = await call('GET', `/buildings/${rated.id}/public`, null);
    expect(page.body.data.rating).toEqual({ average: 4, count: 3, distribution: { 1: 0, 2: 0, 3: 1, 4: 1, 5: 1 } });
  });
});

describe('video tours on the public pages (free for everyone)', () => {
  it('lists ready tours on the building page, and a unit page gets its own plus the whole-building ones', async () => {
    process.env.PASS_REQUIRED = '1'; // a Guest on a pass-gated platform still sees videos
    try {
      const areaId = await makeArea('PB videos');
      const b = await seedBuilding({ areaId, listerId: landlord.id, name: 'Video House', types: [
        { categoryId: ref.categoryA, currencyId: ref.kes, rentAmount: 9000, vacant: 1, name: 'U1' },
        { categoryId: ref.categoryA, currencyId: ref.kes, rentAmount: 9500, vacant: 1, name: 'U2' },
      ] });
      const video = async (title: string, unit: string | null, status = 'ready', sort = 0) => {
        const [f] = await db('files').insert({ public_id: `test/${generateUuidV7()}`, resource_type: 'video', delivery_type: 'upload', format: 'mp4', original_name: 'v.mp4', mime_type: 'video/mp4', size_bytes: 10, visibility: 'public', uploaded_by: landlord.id, storage_driver: 'cloudinary' }).returning('id');
        await db('videos').insert({ building_id: b.id, space_type_id: unit, title, status, source_key: `uploads/${generateUuidV7()}`, file_id: f.id, duration_seconds: 42, consent_confirmed_at: db.fn.now(), uploaded_by: landlord.id, sort_order: sort });
      };
      await video('Whole building', null, 'ready', 0);
      await video('Unit one', b.typeIds[0]!, 'ready', 1);
      await video('Still processing', null, 'processing', 2);

      const guest = await call('GET', `/buildings/${b.id}/public`, null);
      expect(guest.status).toBe(200);
      expect(guest.body.data.videos.map((v: Body) => v.title)).toEqual(['Whole building', 'Unit one']);
      expect(guest.body.data.videos[0]).toMatchObject({ durationSeconds: 42, unitId: null });
      expect(guest.body.data.videos[0].url).toBeString();

      const u1 = await call('GET', `/space-types/${b.typeIds[0]}/public`, null);
      expect(u1.body.data.videos.map((v: Body) => v.title)).toEqual(['Whole building', 'Unit one']);
      const u2 = await call('GET', `/space-types/${b.typeIds[1]}/public`, null);
      expect(u2.body.data.videos.map((v: Body) => v.title)).toEqual(['Whole building']);
    } finally {
      delete process.env.PASS_REQUIRED;
    }
  });
});

describe('the photo driver at the call sites', () => {
  const R2 = { R2_ACCOUNT_ID: 'acct', R2_ACCESS_KEY_ID: 'k', R2_SECRET_ACCESS_KEY: 's', R2_BUCKET_PUBLIC: 'pub', R2_BUCKET_PRIVATE: 'priv', R2_PUBLIC_BASE_URL: 'https://r2-cdn.test' };
  afterAll(() => {
    for (const k of Object.keys(R2)) delete process.env[k];
    resetStorageCache();
  });

  it('builds cover URLs from each file row, so a Cloudinary row and an R2 row coexist (search and building page)', async () => {
    delete process.env.PASS_REQUIRED;
    const areaId = await makeArea('PB driver');
    const r2 = await build(areaId, 'Driver R2', 1);
    await build(areaId, 'Driver Cloudinary', 1);
    await db('files').whereIn('id', db('photos').where({ building_id: r2.id, category: 'cover' }).select('file_id')).update({ storage_driver: 'r2' });
    Object.assign(process.env, R2); // STORAGE_DRIVER stays unset: new uploads would still go to Cloudinary
    resetStorageCache();

    const res = await search({ areaId }, hunter.token);
    expect(res.status).toBe(200);
    const thumb = (name: string): string => res.body.data.items.find((i: Body) => i.name === name).coverPhoto.thumb;
    expect(thumb('Driver R2')).toContain('https://r2-cdn.test');
    expect(thumb('Driver Cloudinary')).not.toContain('r2-cdn.test');
    const page = await call('GET', `/buildings/${r2.id}/public`, null);
    expect(page.body.data.photos.cover.urls.thumb).toBe(thumb('Driver R2'));
  });
});

describe('the services page puts featured providers first and labels them', () => {
  it('orders a featured provider before the free listing in its category, in the Nairobi-dated window', async () => {
    delete process.env.PASS_REQUIRED;
    const areaId = await makeArea('PB services');
    const cat = await db('service_categories').where({ code: 'water_refill' }).first('id');
    const mk = async (name: string) => {
      const [p] = await db('service_providers').insert({ name, category_id: cat.id, phone: '+254700330001', languages: ['en'], starts_on: day(-1), ends_on: day(30), status: 'active', created_by: adminId }).returning('id');
      await db('provider_areas').insert({ provider_id: p.id, area_id: areaId });
      return p.id as string;
    };
    await mk('A Free Listing');
    const star = await mk('Z Paid Provider');
    await db('featured_placements').insert({ provider_id: star, area_id: areaId, starts_on: day(-1), ends_on: day(30), status: 'active', created_by: adminId });

    const res = await call('GET', `/services?areaId=${areaId}`, null);
    expect(res.status).toBe(200);
    expect(res.body.data.items.map((p: Body) => [p.name, p.featured, p.label])).toEqual([
      ['Z Paid Provider', true, 'featured'],
      ['A Free Listing', false, null],
    ]);
    const other = await call('GET', `/services?areaId=${await makeArea('PB services other')}`, null);
    expect(other.body.data.items).toEqual([]);
  });
});
