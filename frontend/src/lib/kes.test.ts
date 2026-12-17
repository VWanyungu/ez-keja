import { describe, expect, it } from 'vitest';
import { formatDate, formatKes, formatMinutes, parseApiDate, todayNairobi, toMsisdn } from './kes';

describe('kes helpers', () => {
  it('formats whole shillings with thousands separators', () => {
    expect(formatKes(1500)).toBe('KES 1,500');
    expect(formatKes(0)).toBe('KES 0');
  });

  it('normalises Kenyan mobile numbers and rejects the rest', () => {
    expect(toMsisdn('0712 345 678')).toBe('254712345678');
    expect(toMsisdn('+254 112 345 678')).toBe('254112345678');
    expect(toMsisdn('254712345678')).toBe('254712345678');
    expect(toMsisdn('0212345678')).toBeNull();
    expect(toMsisdn('12345')).toBeNull();
  });

  it('reads API microseconds and Nairobi calendar days', () => {
    expect(parseApiDate('2026-12-20T08:00:00.123456Z').toISOString()).toBe('2026-12-20T08:00:00.123Z');
    expect(parseApiDate('2026-12-20').toISOString()).toBe('2026-12-19T21:00:00.000Z');
    expect(formatDate('2026-12-20', 'en')).toContain('20');
    expect(formatDate(null, 'en')).toBe('');
  });

  it('uses the Nairobi day, not the UTC day', () => {
    expect(todayNairobi(new Date('2026-12-20T22:30:00Z'))).toBe('2026-12-21');
  });

  it('writes minutes as hours when it can', () => {
    expect(formatMinutes(45)).toBe('45 min');
    expect(formatMinutes(150)).toBe('2 h 30 min');
    expect(formatMinutes(120)).toBe('2 h');
  });
});
