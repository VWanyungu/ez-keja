import { describe, expect, it } from 'bun:test';
import { parseVisitBody } from './schemas.js';
import { visitState } from './service.js';
import { nairobiDate, nairobiWeekStart } from './week.js';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('Nairobi week', () => {
  it('starts on Monday in Nairobi time, not UTC', () => {
    expect(nairobiWeekStart(new Date('2026-12-17T10:00:00Z'))).toBe('2026-12-14'); // Thursday
    expect(nairobiWeekStart(new Date('2026-12-13T21:00:00Z'))).toBe('2026-12-14'); // Sunday 21:00 UTC is Monday 00:00 in Nairobi
    expect(nairobiWeekStart(new Date('2026-12-13T20:59:59Z'))).toBe('2026-12-07'); // one second earlier: still Sunday
    expect(nairobiWeekStart(new Date('2026-12-14T00:00:00Z'))).toBe('2026-12-14');
    expect(nairobiWeekStart(new Date('2027-01-01T00:00:00Z'))).toBe('2026-12-28'); // across the year end
  });

  it('gives the Nairobi calendar date', () => {
    expect(nairobiDate(new Date('2026-12-17T22:00:00Z'))).toBe('2026-12-18');
  });
});

describe('visit state', () => {
  const now = new Date('2026-12-17T10:00:00Z'); // Thursday
  const assignedAt = new Date('2026-11-01T10:00:00Z');
  it('is ok once a visit is recorded this Nairobi week', () => {
    expect(visitState({ lastVisitAt: new Date('2026-12-14T06:00:00Z'), assignedAt, now, overdueAfterDays: 7 })).toBe('ok');
  });
  it('is due after a week boundary and overdue from seven days without a visit', () => {
    expect(visitState({ lastVisitAt: new Date('2026-12-12T10:00:00Z'), assignedAt, now, overdueAfterDays: 7 })).toBe('due');
    expect(visitState({ lastVisitAt: new Date('2026-12-10T10:00:00Z'), assignedAt, now, overdueAfterDays: 7 })).toBe('overdue');
  });
  it('counts from the assignment when there was never a visit', () => {
    expect(visitState({ lastVisitAt: null, assignedAt: new Date('2026-12-16T10:00:00Z'), now, overdueAfterDays: 7 })).toBe('due');
    expect(visitState({ lastVisitAt: null, assignedAt, now, overdueAfterDays: 7 })).toBe('overdue');
  });
});

describe('visit body (no geotag, no client time)', () => {
  const ok = { photoFileId: uuid(1), counts: [{ spaceTypeId: uuid(2), vacantCount: 0 }] };
  it('accepts the photo, the counts and a note', () => {
    expect(parseVisitBody({ ...ok, note: ' all good ' }).note).toBe('all good');
  });
  it.each(['lat', 'lng', 'latitude', 'location', 'visitedAt', 'exif'])('refuses %s instead of dropping it', (field) => {
    expect(() => parseVisitBody({ ...ok, [field]: 1 })).toThrow(/not allowed/);
    expect(() => parseVisitBody({ ...ok, counts: [{ spaceTypeId: uuid(2), vacantCount: 1, [field]: 1 }] })).toThrow(/not allowed/);
  });
  it('refuses empty counts and a negative count', () => {
    expect(() => parseVisitBody({ ...ok, counts: [] })).toThrow();
    expect(() => parseVisitBody({ ...ok, counts: [{ spaceTypeId: uuid(2), vacantCount: -1 }] })).toThrow();
  });
});
