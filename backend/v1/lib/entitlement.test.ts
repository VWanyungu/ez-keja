import { describe, expect, it } from 'bun:test';
import { isAssistedSearchEnabled, isPassRequired, requireAssistedSearchEnabled } from './feature-flags.js';
import { activePassUserIds, hasActivePass, requireEntitlement } from './entitlement.js';
import { HttpError } from './http-error.js';

describe('isPassRequired / isAssistedSearchEnabled', () => {
  it('default off and accept only 1 or true', () => {
    for (const fn of [isPassRequired, isAssistedSearchEnabled]) {
      expect(fn({})).toBe(false);
      expect(fn({ PASS_REQUIRED: '0', ASSISTED_SEARCH_ENABLED: 'no' })).toBe(false);
    }
    expect(isPassRequired({ PASS_REQUIRED: '1' })).toBe(true);
    expect(isPassRequired({ PASS_REQUIRED: ' TRUE ' })).toBe(true);
    expect(isAssistedSearchEnabled({ ASSISTED_SEARCH_ENABLED: 'true' })).toBe(true);
  });

  it('the assisted-search gate answers 404 FEATURE_DISABLED while off and passes while on', () => {
    let off: unknown = 'untouched';
    requireAssistedSearchEnabled({})({} as never, {} as never, (err?: unknown) => (off = err));
    expect(off).toBeInstanceOf(HttpError);
    expect(off).toMatchObject({ status: 404, code: 'FEATURE_DISABLED' });
    let on: unknown = 'untouched';
    requireAssistedSearchEnabled({ ASSISTED_SEARCH_ENABLED: '1' })({} as never, {} as never, (err?: unknown) => (on = err));
    expect(on).toBeUndefined();
  });
});

describe('entitlement with the switch off (no database is touched)', () => {
  it('grants everyone, guests included', async () => {
    expect(await hasActivePass('00000000-0000-0000-0000-000000000000', undefined, {})).toBe(true);
    const ids = ['a', 'b'];
    expect([...(await activePassUserIds(ids, undefined, {}))].sort()).toEqual(ids);
    await expect(requireEntitlement(null, 'vacancies', { env: {} })).resolves.toBeUndefined();
    await expect(requireEntitlement('u', 'viewing', { env: { PASS_REQUIRED: '0' } })).resolves.toBeUndefined();
  });

  it('activePassUserIds of an empty list is empty without a query', async () => {
    expect((await activePassUserIds([], undefined, { PASS_REQUIRED: '1' })).size).toBe(0);
  });
});

describe('requireEntitlement with the switch on', () => {
  it('answers 401 to a guest before touching the database', async () => {
    await expect(requireEntitlement(null, 'contact', { env: { PASS_REQUIRED: '1' } })).rejects.toMatchObject({ status: 401 });
  });
});
