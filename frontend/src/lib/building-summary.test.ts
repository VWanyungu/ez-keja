import { describe, expect, it } from 'vitest';
import {
  collectBuildingPhotos,
  formatDistance,
  formatDuration,
  formatMoney,
  startingRentLabel,
} from './building-summary';
import type { PublicBuildingPage, PublicSpaceType } from '@/types/building';

function makeSpaceType(overrides: Partial<PublicSpaceType> = {}): PublicSpaceType {
  return {
    id: 'st-1',
    name: 'Bedsitter · Type A',
    category: { id: 'cat-1', code: 'bedsitter', nameEn: 'Bedsitter', nameSw: 'Bedsitter' },
    sizeSqm: 26,
    currency: { id: 'cur-kes', code: 'KES' },
    rentAmount: 7500,
    depositAmount: 7500,
    vacantCount: 2,
    fullyLet: false,
    lastConfirmedAt: new Date().toISOString(),
    confirmedDaysAgo: 0,
    outdated: false,
    photo: null,
    ...overrides,
  };
}

describe('startingRentLabel', () => {
  it('picks the lowest vacant KES rent and ignores fully-let types', () => {
    const types = [
      makeSpaceType({ id: 'let', rentAmount: 3000, vacantCount: 0, fullyLet: true }),
      makeSpaceType({ id: 'usd', currency: { id: 'usd', code: 'USD' }, rentAmount: 50 }),
      makeSpaceType({ id: 'kes-hi', rentAmount: 12000 }),
      makeSpaceType({ id: 'kes-lo', rentAmount: 7000 }),
    ];
    expect(startingRentLabel(types)).toEqual({ currencyCode: 'KES', amount: 7000 });
  });

  it('returns null when every space type is Fully let', () => {
    expect(startingRentLabel([makeSpaceType({ vacantCount: 0, fullyLet: true })])).toBeNull();
  });
});

describe('collectBuildingPhotos', () => {
  it('orders cover, grounds, surroundings, and space-type photos', () => {
    const photo = (id: string) => ({
      id,
      sortOrder: 0,
      urls: { thumb: `t/${id}`, medium: `m/${id}`, full: `f/${id}` },
    });
    const building: PublicBuildingPage = {
      id: 'b1',
      name: 'Mountain View',
      area: { id: 'a1', name: 'Matasia' },
      location: { latitude: -1.36, longitude: 36.68 },
      description: null,
      photos: { cover: photo('c1'), grounds: [photo('g1')], surroundings: [photo('s1')] },
      management: { type: 'agent', name: 'Wanjiku', profileUserId: null },
      verification: { account: 'verified', building: 'verified' },
      latestUpdate: null,
      outdated: false,
      spaceTypes: [
        makeSpaceType({ id: 'st-1', name: 'Type A', photo: { thumb: 't/st', medium: 'm/st', full: 'f/st' } }),
      ],
      contact: null,
      rating: { average: null, count: 0, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } },
      videos: [],
      access: { vacancies: true, contact: true, viewing: true, lockedReason: null },
    };
    expect(collectBuildingPhotos(building).map((p) => p.label)).toEqual(['cover', 'grounds', 'surroundings', 'space']);
  });
});

describe('formatters', () => {
  it('formats money, duration and distance cleanly', () => {
    expect(formatMoney('KES', 9500)).toBe('KES 9,500');
    expect(formatDuration(3120)).toBe('52 min');
    expect(formatDuration(5400)).toBe('1 hr 30 min');
    expect(formatDistance(650)).toBe('650 m');
    expect(formatDistance(14200)).toBe('14.2 km');
  });
});
