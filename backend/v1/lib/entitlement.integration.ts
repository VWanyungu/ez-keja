import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import db from '../db/knex.js';
import { mailTestAddress } from './mail-test-address.js';
import { activePassUserIds, hasActivePass, hasActivePassRecord, requireEntitlement } from './entitlement.js';
import {
  makeArea,
  referenceData,
  register,
  seedBuilding,
  startApp,
  stopApp,
  type Account,
} from '../modules/search/search-fixtures.js';

beforeAll(startApp);
afterAll(stopApp);

const ON = { PASS_REQUIRED: '1' };
const OFF = {};
let tag = 0;
const email = (name: string) => mailTestAddress(`ent-${name}-${Date.now()}-${(tag += 1)}`);

let adminId: string;
let hunter: Account;
let passHolder: Account;
let expired: Account;
let revoked: Account;
let future: Account;
let azkejaAgent: Account;
let caretaker: Account;
let landlord: Account;
let maintainer: Account;
let buildingId: string;

async function grant(userId: string, startsInDays: number, endsInDays: number, revokedAt = false) {
  await db('passes').insert({
    user_id: userId,
    source: 'admin_grant',
    granted_by: adminId,
    starts_at: db.raw(`now() + make_interval(days => ${startsInDays})`),
    expires_at: db.raw(`now() + make_interval(days => ${endsInDays})`),
    revoked_at: revokedAt ? db.fn.now() : null,
    revoked_reason: revokedAt ? 'test' : null,
  });
}

describe('lib/entitlement (PostgreSQL integration)', () => {
  beforeAll(async () => {
    adminId = ((await db('auth_users').where({ email: 'admin@khunt.local' }).first('id')) as { id: string }).id;
    hunter = await register(email('hunter'), 'client');
    passHolder = await register(email('holder'), 'client');
    expired = await register(email('expired'), 'client');
    revoked = await register(email('revoked'), 'client');
    future = await register(email('future'), 'client');
    azkejaAgent = await register(email('agent'), 'agent'); // agent_type 'agent'
    caretaker = await register(email('caretaker'), 'agent');
    await db('profiles').where({ user_id: caretaker.id }).update({ agent_type: 'caretaker' });
    landlord = await register(email('landlord'), 'landlord');
    maintainer = await register(email('maintainer'), 'landlord', '+254700123456');

    await grant(passHolder.id, -1, 13);
    await grant(expired.id, -20, -6);
    await grant(revoked.id, -1, 13, true);
    await grant(future.id, 5, 19); // bought ahead: only counts from its start

    const ref = await referenceData();
    const area = await makeArea('Entitlement area');
    ({ id: buildingId } = await seedBuilding({
      areaId: area,
      listerId: maintainer.id,
      types: [{ categoryId: ref.categoryA, currencyId: ref.kes, vacant: 1 }],
    }));
  });

  it('hasActivePassRecord reads the data only: active, not expired, not revoked, already started', async () => {
    expect(await hasActivePassRecord(passHolder.id)).toBe(true);
    for (const user of [hunter, expired, revoked, future]) expect(await hasActivePassRecord(user.id)).toBe(false);
  });

  it('with the switch ON: pass holders, Admins and Azkeja agents are entitled; caretakers, landlords and hunters are not', async () => {
    expect(await hasActivePass(passHolder.id, db, ON)).toBe(true);
    expect(await hasActivePass(adminId, db, ON)).toBe(true);
    expect(await hasActivePass(azkejaAgent.id, db, ON)).toBe(true);
    for (const user of [hunter, expired, revoked, future, caretaker, landlord, maintainer]) {
      expect(await hasActivePass(user.id, db, ON), user.id).toBe(false);
    }
  });

  it('with the switch OFF everyone is entitled', async () => {
    expect(await hasActivePass(hunter.id, db, OFF)).toBe(true);
  });

  it('activePassUserIds answers a whole list in one call and ignores duplicates', async () => {
    const ids = [hunter.id, passHolder.id, adminId, caretaker.id, passHolder.id];
    expect([...(await activePassUserIds(ids, db, ON))].sort()).toEqual([passHolder.id, adminId].sort());
    expect((await activePassUserIds(ids, db, OFF)).size).toBe(4);
  });

  it('requireEntitlement: 401 guest, 403 PASS_REQUIRED with data, pass holder and maintainer (own building only) through', async () => {
    await expect(requireEntitlement(null, 'vacancies', { env: ON })).rejects.toMatchObject({ status: 401 });
    await expect(requireEntitlement(hunter.id, 'viewing', { env: ON })).rejects.toMatchObject({
      status: 403,
      code: 'PASS_REQUIRED',
      data: { requirement: 'viewing', loggedIn: true },
    });
    await expect(requireEntitlement(passHolder.id, 'contact', { env: ON })).resolves.toBeUndefined();
    await expect(requireEntitlement(maintainer.id, 'contact', { env: ON })).rejects.toMatchObject({ status: 403 });
    await expect(requireEntitlement(maintainer.id, 'contact', { env: ON, buildingId })).resolves.toBeUndefined();
    await expect(requireEntitlement(hunter.id, 'contact', { env: ON, buildingId })).rejects.toMatchObject({ status: 403 });
    await expect(requireEntitlement(hunter.id, 'contact', { env: OFF, buildingId })).resolves.toBeUndefined();
  });

  it('a pass row is a valid money-free grant but a payment pass needs its charge (ck_passes_charge)', async () => {
    const insert = async () =>
      void (await db('passes').insert({ user_id: hunter.id, source: 'payment', starts_at: db.fn.now(), expires_at: db.raw("now() + interval '1 day'") }));
    await expect(insert()).rejects.toThrow(/ck_passes_charge/);
  });
});
