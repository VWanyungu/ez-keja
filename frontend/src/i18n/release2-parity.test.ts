import { describe, expect, it } from 'vitest';
import { enAssistedSearch, swAssistedSearch } from './assisted-search';
import { enEarnings, swEarnings } from './earnings';
import { enVisits, swVisits } from './visits';

describe('release 2 strings', () => {
  it.each([
    ['assisted search', enAssistedSearch, swAssistedSearch],
    ['earnings', enEarnings, swEarnings],
    ['visits', enVisits, swVisits],
  ])('%s: Kiswahili has every English key and no extras', (_name, en, sw) => {
    expect(Object.keys(sw).sort()).toEqual(Object.keys(en).sort());
  });
});
