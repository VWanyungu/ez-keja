import { describe, expect, it } from 'vitest';
import { en } from '@/i18n/messages';
import type { Area } from '@/types/reference';
import { createAlertSchema, toAlertInput } from './alerts';
import { createSessionSchema, walkInSchema } from './viewing-queue';

const t = ((key: keyof typeof en) => key) as never;
const NOW = new Date('2027-02-01T08:00:00').getTime();

describe('createSessionSchema', () => {
  const ok = { startsAt: '2027-02-02T10:00', endsAt: '2027-02-02T12:00', slotMinutes: 30, capacityPerSlot: 2 };
  const schema = createSessionSchema(t, () => NOW);

  it('accepts a normal session', () => expect(schema.safeParse(ok).success).toBe(true));

  it.each([
    ['in the past', { startsAt: '2027-01-31T10:00', endsAt: '2027-01-31T12:00' }, 'startsAt'],
    ['ending before it starts', { endsAt: '2027-02-02T09:00' }, 'endsAt'],
    ['longer than 8 hours', { endsAt: '2027-02-02T19:00' }, 'endsAt'],
    ['shorter than one slot', { endsAt: '2027-02-02T10:15' }, 'endsAt'],
  ])('refuses a session %s', (_n, patch, path) => {
    const r = schema.safeParse({ ...ok, ...patch });
    expect(r.success).toBe(false);
    expect(r.error?.issues.some((i) => i.path[0] === path)).toBe(true);
  });
});

describe('walkInSchema', () => {
  it('takes a first name and refuses contact details', () => {
    const schema = walkInSchema(t);
    expect(schema.safeParse({ label: 'Hunter 3' }).success).toBe(true);
    expect(schema.safeParse({ label: 'a@b.co' }).success).toBe(false);
    expect(schema.safeParse({ label: '0712 345 678' }).success).toBe(false);
  });
});

describe('alerts', () => {
  const schema = createAlertSchema(t);
  const base = { where: 'area', areaId: 'a1', radiusKm: '', categoryId: '', rentMin: '', rentMax: '', currencyId: '' } as const;
  const areas = [{ id: 'a1', centreLat: -1.3, centreLng: 36.8 }] as unknown as Area[];

  it('needs a radius inside 0.5 to 25 km for a distance alert', () => {
    expect(schema.safeParse({ ...base, where: 'radius', radiusKm: '2' }).success).toBe(true);
    expect(schema.safeParse({ ...base, where: 'radius', radiusKm: '40' }).success).toBe(false);
    expect(schema.safeParse({ ...base, where: 'radius' }).success).toBe(false);
  });

  it('refuses a rent range that is upside down', () => {
    expect(schema.safeParse({ ...base, rentMin: '20000', rentMax: '10000' }).success).toBe(false);
  });

  it('sends the area, or the area centre with a radius, never both', () => {
    expect(toAlertInput({ ...base }, areas)).toEqual({ areaId: 'a1' });
    expect(toAlertInput({ ...base, where: 'radius', radiusKm: '3' }, areas)).toEqual({ lat: -1.3, lng: 36.8, radiusKm: 3 });
  });

  it('adds the currency only with a rent bound', () => {
    expect(toAlertInput({ ...base, rentMax: '15000', currencyId: 'kes' }, areas)).toEqual({ areaId: 'a1', rentMax: 15000, currencyId: 'kes' });
  });
});
