import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test';
import db from '../../db/knex.js';
import { call, daysAgo, makeArea, referenceData, register, seedBuilding, startApp, stopApp, type Account, type Body } from '../search/search-fixtures.js';

/**
 * Release 2 design 01 sections 5 and 6: the public pages, lister profile and contact events in the three modes.
 * `off` is release 1 (PASS_REQUIRED unset), `free` the switch on for a hunter with no pass, `pass` for a holder.
 * The release 1 assertions themselves stay in public-pages.integration.ts, which runs with the switch off.
 */
beforeAll(startApp);
afterAll(async () => {
  delete process.env.PASS_REQUIRED;
  await stopApp();
});

/** Keys of vacancy facts; the `access` marker object is the one place the word contact may appear. */
const LEAK_KEYS = /vacant|fullyLet|lastConfirmed|confirmedDaysAgo|outdated|latestUpdate|hasVacancy/i;
function assertNoVacancyKeys(json: unknown, path = '$'): void {
  if (Array.isArray(json)) json.forEach((v, i) => assertNoVacancyKeys(v, `${path}[${i}]`));
  else if (typeof json === 'object' && json !== null) {
    for (const [k, v] of Object.entries(json)) {
      expect(LEAK_KEYS.test(k), `${path}.${k} leaks vacancy data`).toBe(false);
      assertNoVacancyKeys(v, `${path}.${k}`);
    }
  }
}

const LANDLORD_PHONE = '+254700310001';
let landlord: Account;
let hunter: Account;
let holder: Account;
let b: { id: string; typeIds: string[] };

beforeAll(async () => {
  landlord = await register('p1pm-landlord@example.com', 'landlord', LANDLORD_PHONE);
  hunter = await register('p1pm-hunter@example.com', 'client');
  holder = await register('p1pm-holder@example.com', 'client');
  const adminId = ((await db('auth_users').where({ email: 'admin@khunt.local' }).first('id')) as { id: string }).id;
  await db('passes').insert({ user_id: holder.id, source: 'admin_grant', granted_by: adminId, starts_at: db.raw("now() - interval '1 day'"), expires_at: db.raw("now() + interval '10 days'") });
  const ref = await referenceData();
  b = await seedBuilding({
    areaId: await makeArea('P1 Pages'),
    listerId: landlord.id,
    types: [
      { categoryId: ref.categoryA, currencyId: ref.kes, name: 'Open', rentAmount: 10000, vacant: 2, confirmedAt: daysAgo(2) },
      { categoryId: ref.categoryA, currencyId: ref.kes, name: 'Let', rentAmount: 12000, vacant: 0 },
    ],
  });
});

describe.each(['off', 'free', 'pass'] as const)('public pages, mode %s', (mode) => {
  const token = (): string => (mode === 'pass' ? holder.token : hunter.token);
  const locked = mode === 'free';
  beforeEach(() => {
    if (mode === 'off') delete process.env.PASS_REQUIRED;
    else process.env.PASS_REQUIRED = '1';
  });

  it('building page: vacancy facts and contact only when entitled; the listing itself always', async () => {
    const res = await call('GET', `/buildings/${b.id}/public`, token());
    expect(res.status).toBe(200);
    const page = res.body.data;
    expect(page.spaceTypes.map((t: Body) => t.name)).toEqual(['Open', 'Let']); // every live space type, always
    expect(page.spaceTypes[0]).toMatchObject({ rentAmount: 10000 });
    if (locked) {
      assertNoVacancyKeys(page.spaceTypes);
      for (const k of ['latestUpdate', 'outdated']) expect(k in page).toBe(false);
      expect(page.contact).toBeNull();
      expect(JSON.stringify(res.body)).not.toContain(LANDLORD_PHONE);
      expect(page.access).toMatchObject({ vacancies: false, contact: false, lockedReason: 'pass' });
    } else {
      expect(page.spaceTypes[0]).toMatchObject({ vacantCount: 2, fullyLet: false, confirmedDaysAgo: 2 });
      expect(page.spaceTypes[1]).toMatchObject({ vacantCount: 0, fullyLet: true });
      expect(page.contact).toMatchObject({ phone: LANDLORD_PHONE });
      expect(page.access).toMatchObject({ vacancies: true, contact: true, lockedReason: null });
    }
  });

  it('building page for a Guest: never the phone; with the switch on no contact and no vacancy facts', async () => {
    const res = await call('GET', `/buildings/${b.id}/public`, null);
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain(LANDLORD_PHONE);
    if (mode !== 'off') {
      // with the switch on a Guest has no pass, whatever the mode label says about the hunter
      assertNoVacancyKeys(res.body.data.spaceTypes);
      expect(res.body.data.contact).toBeNull();
      expect(res.body.data.access.lockedReason).toBe('login');
    } else {
      expect(res.body.data.contact).toMatchObject({ phone: null, phoneRequiresLogin: true });
    }
  });

  it('space-type page follows the same rule', async () => {
    const res = await call('GET', `/space-types/${b.typeIds[0]}/public`, token());
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ name: 'Open', rentAmount: 10000 });
    if (locked) {
      for (const k of ['vacantCount', 'fullyLet', 'confirmedDaysAgo', 'outdated']) expect(k in res.body.data).toBe(false);
      expect(res.body.data.contact).toBeNull();
    } else {
      expect(res.body.data).toMatchObject({ vacantCount: 2, fullyLet: false });
      expect(res.body.data.contact).toMatchObject({ phone: LANDLORD_PHONE });
    }
  });

  it('lister profile: the phone follows the entitlement (the login rule while the switch is off)', async () => {
    const res = await call('GET', `/listers/${landlord.id}`, token());
    expect(res.status).toBe(200);
    expect(res.body.data.phone).toBe(locked ? null : LANDLORD_PHONE);
    expect(res.body.data.access.contact).toBe(!locked);
    const guest = await call('GET', `/listers/${landlord.id}`, null);
    expect(guest.body.data.phone).toBeNull();
    expect(JSON.stringify(guest.body)).not.toContain(LANDLORD_PHONE);
    if (mode === 'off') expect(guest.body.data.phoneRequiresLogin).toBe(true);
    else expect('phoneRequiresLogin' in guest.body.data).toBe(false);
  });

  it('contact event: 201 when entitled, 403 PASS_REQUIRED for a hunter without a pass, 401 for a Guest; no row when refused', async () => {
    const count = async () => Number((await db('contact_events').where({ building_id: b.id }).count({ n: '*' }).first())!.n);
    const before = await count();
    const member = await call('POST', `/buildings/${b.id}/contact-events`, token());
    if (locked) {
      expect(member.status).toBe(403);
      expect(member.body.code).toBe('PASS_REQUIRED');
      expect(await count()).toBe(before);
      const guest = await call('POST', `/buildings/${b.id}/contact-events`, null);
      expect(guest.status).toBe(401);
      expect(await count()).toBe(before);
    } else {
      expect(member.status).toBe(201);
      expect(await count()).toBe(before + 1);
    }
  });
});
