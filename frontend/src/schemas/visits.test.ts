import { describe, expect, it } from 'vitest';
import { agreedAtIso } from './visits';

describe('agreedAtIso', () => {
  it('uses noon Nairobi time for a past day', () => {
    expect(agreedAtIso('2026-12-10', new Date('2026-12-17T08:00:00Z'))).toBe('2026-12-10T09:00:00.000Z');
  });

  it('never lands in the future when the day is today and noon has not come', () => {
    const now = new Date('2026-12-17T05:00:00Z');
    expect(agreedAtIso('2026-12-17', now)).toBe(now.toISOString());
  });
});
