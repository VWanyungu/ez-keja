import { describe, expect, it } from 'vitest';
import type { MyBuilding, MyBuildingSpaceType } from '@/types/lister';
import { countFilters, filterBuildings, parseFilter } from './filters';

const spaceType = (overrides: Partial<MyBuildingSpaceType> = {}): MyBuildingSpaceType => ({
  id: 'st',
  name: 'Bedsitter',
  categoryId: 'c',
  sizeSqm: 20,
  rentMode: 'fixed',
  rentAmount: 9000,
  currencyId: 'kes',
  depositAmount: 9000,
  vacantCount: 1,
  lastConfirmedAt: '2026-01-01T00:00:00.000000Z',
  daysSinceConfirmed: 0,
  freshness: 'fresh',
  ...overrides,
});

const building = (id: string, name: string, spaceTypes: MyBuildingSpaceType[]): MyBuilding => ({
  id,
  name,
  areaId: `area-${id}`,
  status: 'published',
  verificationStatus: 'verified',
  version: 1,
  updatedAt: '2026-01-01T00:00:00Z',
  latestUpdate: null,
  freshness: 'fresh',
  pendingViewingCount: 0,
  managementType: 'agent',
  coverPhoto: null,
  spaceTypes,
});

const outdated = building('a', 'Mountain View', [spaceType({ freshness: 'may_be_outdated' })]);
const fullyLet = building('b', 'Ngong Court', [spaceType({ vacantCount: 0, freshness: 'not_applicable' })]);
const fine = building('c', 'Kiserian Heights', [spaceType()]);
const empty = building('d', 'Brand new', []);
const all = [outdated, fullyLet, fine, empty];
const areaName = (id: string) => (id === 'area-c' ? 'Kajiado' : 'Ngong');

describe('building filters', () => {
  it('counts what each chip would show, and an empty building is not fully let', () => {
    expect(countFilters(all)).toEqual({ all: 4, confirming: 1, let: 1 });
  });

  it('filters by chip', () => {
    expect(filterBuildings(all, 'confirming', '', areaName)).toEqual([outdated]);
    expect(filterBuildings(all, 'let', '', areaName)).toEqual([fullyLet]);
  });

  it('searches the building name and the area name, ignoring case', () => {
    expect(filterBuildings(all, 'all', ' KISERIAN ', areaName)).toEqual([fine]);
    expect(filterBuildings(all, 'all', 'kajiado', areaName)).toEqual([fine]);
  });

  it('falls back to all for an unknown filter in the URL', () => {
    expect(parseFilter('nonsense')).toBe('all');
    expect(parseFilter(null)).toBe('all');
    expect(parseFilter('let')).toBe('let');
  });
});
