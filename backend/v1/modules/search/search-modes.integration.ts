import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test';
import db from '../../db/knex.js';
import {
  call,
  daysAgo,
  makeArea,
  referenceData,
  register,
  seedBuilding,
  startApp,
  stopApp,
  type Account,
  type Body,
} from './search-fixtures.js';

/**
 * Release 2 design 01 section 7: the search in its three modes. `off` is release 1 (PASS_REQUIRED unset), `free` is
 * the switch on for a hunter with no pass, `pass` is the switch on for a pass holder. The release 1 assertions
 * themselves stay in search.integration.ts, which runs with the switch off.
 */
beforeAll(startApp);
afterAll(async () => {
  delete process.env.PASS_REQUIRED;
  await stopApp();
});

/** No key that names a vacancy fact, and no contact, anywhere in a response. */
export const LEAK_KEYS = /vacant|fullyLet|lastConfirmed|confirmedDaysAgo|outdated|latestUpdate|hasVacancy|^contact$/i;
export function assertNoVacancyLeak(json: unknown, path = '$'): void {
  if (Array.isArray(json)) json.forEach((v, i) => assertNoVacancyLeak(v, `${path}[${i}]`));
  else if (typeof json === 'object' && json !== null) {
    for (const [k, v] of Object.entries(json)) {
      if (k === 'access') continue; // the explicit "locked" marker, the one place the word contact is allowed
      expect(LEAK_KEYS.test(k), `${path}.${k} leaks vacancy data`).toBe(false);
      assertNoVacancyLeak(v, `${path}.${k}`);
    }
  }
}

const idsOf = (res: { body: Body }): string[] => res.body.data.items.map((i: Body) => i.id);
const search = (query: Record<string, string>, token: string | null) => call('GET', `/search/buildings?${new URLSearchParams(query)}`, token);

let landlord: Account;
let hunter: Account;
let holder: Account;
let ref: Awaited<ReturnType<typeof referenceData>>;
let areaId: string;
/** Newest first by `published_at` is the reverse of creation order. */
const made: Array<{ id: string; name: string; typeIds: string[]; vacant: boolean }> = [];

beforeAll(async () => {
  landlord = await register('p1sm-landlord@example.com', 'landlord', '+254700300001');
  hunter = await register('p1sm-hunter@example.com', 'client');
  holder = await register('p1sm-holder@example.com', 'client');
  const adminId = ((await db('auth_users').where({ email: 'admin@khunt.local' }).first('id')) as { id: string }).id;
  await db('passes').insert({ user_id: holder.id, source: 'admin_grant', granted_by: adminId, starts_at: db.raw("now() - interval '1 day'"), expires_at: db.raw("now() + interval '10 days'") });
  ref = await referenceData();
  areaId = await makeArea('P1 Modes');
  const spec: Array<{ name: string; rent: number; vacant: number }> = [
    { name: 'Alpha Court', rent: 9000, vacant: 2 },
    { name: 'Bravo Heights', rent: 7000, vacant: 0 }, // fully let
    { name: 'Charlie Place', rent: 12000, vacant: 1 },
    { name: 'Delta House', rent: 7000, vacant: 3 },
    { name: 'Echo Block', rent: 15000, vacant: 0 }, // fully let
    { name: 'Foxtrot Flats', rent: 8000, vacant: 1 },
  ];
  for (const s of spec) {
    const b = await seedBuilding({
      areaId,
      listerId: landlord.id,
      name: s.name,
      types: [{ categoryId: ref.categoryA, currencyId: ref.kes, rentAmount: s.rent, vacant: s.vacant, confirmedAt: daysAgo(s.vacant ? 2 : 1) }],
    });
    made.push({ id: b.id, name: s.name, typeIds: b.typeIds, vacant: s.vacant > 0 });
  }
});

const MODES = ['off', 'free', 'pass'] as const;

describe.each(MODES)('search, mode %s', (mode) => {
  const token = (): string => (mode === 'pass' ? holder.token : hunter.token);
  beforeEach(() => {
    if (mode === 'off') delete process.env.PASS_REQUIRED;
    else process.env.PASS_REQUIRED = '1';
  });

  it('lists the right buildings for the mode, in the right order, with the right keys', async () => {
    const res = await search({ areaId }, token());
    expect(res.status).toBe(200);
    const items: Body[] = res.body.data.items;
    if (mode === 'free') {
      // every live building, newest published first, fully let ones included and indistinguishable
      expect(idsOf(res)).toEqual([...made].reverse().map((m) => m.id));
      expect(res.body.data.total).toBe(made.length);
      assertNoVacancyLeak(res.body);
      expect(res.body.data.access).toEqual({ vacancies: false, contact: false, viewing: false, lockedReason: 'pass' });
      expect(items[0].rent.ranges[0]).toMatchObject({ currencyCode: 'KES' });
    } else {
      // release 1 behaviour: only buildings with a Vacant space type, newest update first
      const vacantIds = made.filter((m) => m.vacant).map((m) => m.id);
      expect([...idsOf(res)].sort()).toEqual([...vacantIds].sort());
      expect(res.body.data.total).toBe(vacantIds.length);
      for (const item of items) expect(item).toMatchObject({ hasVacancy: true, outdated: false });
      expect(items[0].latestUpdate).toMatch(/\.\d{6}Z$/);
      expect(res.body.data.access).toEqual({ vacancies: true, contact: true, viewing: true, lockedReason: null });
    }
  });

  it('a Guest in free mode is told to log in; in the other modes a Guest searches as before', async () => {
    const res = await search({ areaId }, null);
    expect(res.status).toBe(200);
    if (mode === 'free') {
      expect(res.body.data.access.lockedReason).toBe('login');
      assertNoVacancyLeak(res.body);
    } else if (mode === 'off') {
      expect(res.body.data.access.vacancies).toBe(true);
    }
  });

  it('pages through the whole result with every sort and never repeats or skips a building', async () => {
    const sorts = mode === 'free' ? ['listed', 'name'] : ['updated', 'listed', 'name', 'rent_asc'];
    for (const sort of sorts) {
      const seen: string[] = [];
      let cursor: string | null = null;
      for (let guard = 0; guard < 10; guard += 1) {
        const res: { status: number; body: Body } = await search({ areaId, sort, limit: '2', ...(sort === 'rent_asc' ? { currencyId: ref.kes } : {}), ...(cursor ? { cursor } : {}) }, token());
        expect(res.status, `${sort} page ${guard}`).toBe(200);
        if (mode === 'free') assertNoVacancyLeak(res.body);
        seen.push(...idsOf(res));
        cursor = res.body.data.nextCursor;
        if (!cursor) break;
      }
      const expected = mode === 'free' ? made.length : made.filter((m) => m.vacant).length;
      expect(seen, sort).toHaveLength(expected);
      expect(new Set(seen).size, sort).toBe(expected);
      if (sort === 'name') expect(seen.map((id) => made.find((m) => m.id === id)!.name)).toEqual([...seen.map((id) => made.find((m) => m.id === id)!.name)].sort());
    }
  });

  it('rent filters and sorts work on every mode (free mode over all live space types)', async () => {
    const res = await search({ areaId, currencyId: ref.kes, rentMin: '7000', rentMax: '8000', sort: 'rent_asc' }, token());
    expect(res.status).toBe(200);
    const names = res.body.data.items.map((i: Body) => i.name);
    if (mode === 'free') expect(new Set(names)).toEqual(new Set(['Bravo Heights', 'Delta House', 'Foxtrot Flats']));
    else expect(new Set(names)).toEqual(new Set(['Delta House', 'Foxtrot Flats']));
    const rents = res.body.data.items.map((i: Body) => i.rent.ranges[0].min);
    expect([...rents].sort((a: number, b: number) => a - b)).toEqual(rents);
  });

  if (mode === 'free') {
    it('asking for what a free viewer may not have is refused, not silently different', async () => {
      const updated = await search({ areaId, sort: 'updated' }, hunter.token);
      expect(updated.status).toBe(403);
      expect(updated.body.code).toBe('PASS_REQUIRED');
      expect(updated.body.data).toEqual({ requirement: 'vacancies', loggedIn: true });
      expect((await search({ areaId, vacantOnly: 'true' }, hunter.token)).status).toBe(403);
      expect((await search({ areaId, sort: 'updated' }, null)).status).toBe(401);
      expect((await search({ areaId, vacantOnly: 'false' }, hunter.token)).status).toBe(200);
    });
  } else {
    it('vacantOnly=false lists every live building and says which have a vacancy', async () => {
      const res = await search({ areaId, vacantOnly: 'false' }, token());
      expect(res.status).toBe(200);
      expect(idsOf(res)).toHaveLength(made.length);
      const by = new Map<string, Body>(res.body.data.items.map((i: Body) => [i.id, i]));
      for (const m of made) expect(by.get(m.id)!.hasVacancy, m.name).toBe(m.vacant);
      expect(res.body.data.total).toBe(made.length);
    });
  }

  it('the switch is read on every call: the same process answers all three modes', async () => {
    const res = await search({ areaId }, hunter.token);
    expect(res.body.data.access.vacancies).toBe(mode === 'off');
  });
});

describe('a free viewer cannot learn vacancies from search (leak by behaviour)', () => {
  beforeEach(() => {
    process.env.PASS_REQUIRED = '1';
  });

  /** Everything a free viewer can fetch: ids, order, totals, cursors, rent ranges, for every sort and filter. */
  async function snapshot(): Promise<string> {
    const out: unknown[] = [];
    const queries: Array<Record<string, string>> = [{ sort: 'listed' }, { sort: 'name' }, { sort: 'rent_asc', currencyId: ref.kes }, { sort: 'rent_desc', currencyId: ref.kes }, { vacantOnly: 'false' }, { currencyId: ref.kes, rentMin: '7000', rentMax: '9000' }, { categoryId: ref.categoryA }];
    for (const query of queries) {
      let cursor: string | null = null;
      for (let guard = 0; guard < 10; guard += 1) {
        const res: { status: number; body: Body } = await search({ areaId, limit: '2', ...query, ...(cursor ? { cursor } : {}) }, hunter.token);
        expect(res.status).toBe(200);
        assertNoVacancyLeak(res.body);
        out.push(res.body);
        cursor = res.body.data.nextCursor;
        if (!cursor) break;
      }
    }
    return JSON.stringify(out);
  }

  it('flipping vacancy counts through the availability service changes nothing a free viewer can see, byte for byte', async () => {
    const before = await snapshot();
    // Vacant to fully let, fully let to vacant, and a fresh confirmation, through the real availability endpoints.
    const [alpha, bravo, charlie] = [made[0]!, made[1]!, made[2]!];
    expect((await call('POST', `/space-types/${alpha.typeIds[0]}/fully-let`, landlord.token)).status).toBe(200);
    expect((await call('PUT', `/space-types/${bravo.typeIds[0]}/vacant-count`, landlord.token, { vacantCount: 4 })).status).toBe(200);
    expect((await call('PUT', `/space-types/${charlie.typeIds[0]}/vacant-count`, landlord.token, { vacantCount: 9 })).status).toBe(200);
    const after = await snapshot();
    expect(after).toBe(before);

    // ...while the same change IS visible to a pass holder (so the test could fail).
    const holderView = await search({ areaId }, holder.token);
    const ids = idsOf(holderView);
    expect(ids).toContain(bravo.id);
    expect(ids).not.toContain(alpha.id);
    // restore for later tests
    await call('PUT', `/space-types/${alpha.typeIds[0]}/vacant-count`, landlord.token, { vacantCount: 2 });
    await call('POST', `/space-types/${bravo.typeIds[0]}/fully-let`, landlord.token);
    await call('PUT', `/space-types/${charlie.typeIds[0]}/vacant-count`, landlord.token, { vacantCount: 1 });
  });

  it('a removed space type does not count towards a building in free mode, and a building with only removed types disappears', async () => {
    const lone = await seedBuilding({ areaId, listerId: landlord.id, name: 'Zulu Removed', types: [{ categoryId: ref.categoryA, currencyId: ref.kes, vacant: 1, removed: true }] });
    const res = await search({ areaId }, hunter.token);
    expect(idsOf(res)).not.toContain(lone.id);
  });
});
