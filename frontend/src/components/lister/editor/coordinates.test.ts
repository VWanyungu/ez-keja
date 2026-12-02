import { describe, expect, it } from 'vitest';
import { formatCoordinate, parseCoordinate, roundCoordinate, textMatches } from './coordinates';

describe('parseCoordinate', () => {
  it('reads plain, signed, comma and half-typed numbers', () => {
    expect(parseCoordinate('-1.3617', 'lat')).toEqual({ ok: true, value: -1.3617 });
    expect(parseCoordinate(' +36,6569 ', 'lng')).toEqual({ ok: true, value: 36.6569 });
    expect(parseCoordinate('36.', 'lng')).toEqual({ ok: true, value: 36 });
    expect(parseCoordinate('.5', 'lat')).toEqual({ ok: true, value: 0.5 });
  });

  it('treats empty text as not set and rounds past six decimals', () => {
    expect(parseCoordinate('  ', 'lat')).toEqual({ ok: true, value: null });
    expect(parseCoordinate('-1.36170049', 'lat')).toEqual({ ok: true, value: -1.3617 });
  });

  it('rejects text that is not a number', () => {
    for (const text of ['-', 'abc', '1.2.3', '1e3', '--1']) expect(parseCoordinate(text, 'lat')).toEqual({ ok: false, error: 'invalid' });
  });

  it('keeps latitude within 90 and longitude within 180', () => {
    expect(parseCoordinate('90', 'lat')).toEqual({ ok: true, value: 90 });
    expect(parseCoordinate('-90.000001', 'lat')).toEqual({ ok: false, error: 'range' });
    expect(parseCoordinate('180', 'lng')).toEqual({ ok: true, value: 180 });
    expect(parseCoordinate('181', 'lng')).toEqual({ ok: false, error: 'range' });
    expect(parseCoordinate('100', 'lat')).toEqual({ ok: false, error: 'range' });
  });
});

describe('formatCoordinate', () => {
  it('shows at most six decimals and no trailing zeros', () => {
    expect(formatCoordinate(null)).toBe('');
    expect(formatCoordinate(-1.36170049)).toBe('-1.3617');
    expect(formatCoordinate(36)).toBe('36');
    expect(roundCoordinate(0.1 + 0.2)).toBe(0.3);
  });
});

describe('textMatches', () => {
  it('leaves text alone while it still says the same value', () => {
    expect(textMatches('36.', 'lng', 36)).toBe(true);
    expect(textMatches('-1.30', 'lat', -1.3)).toBe(true);
    expect(textMatches('-1.3', 'lat', -1.4)).toBe(false);
  });

  it('keeps unfinished or empty text while the value is null, and drops it when a value arrives', () => {
    expect(textMatches('-', 'lat', null)).toBe(true);
    expect(textMatches('', 'lat', null)).toBe(true);
    expect(textMatches('-', 'lat', -1.3)).toBe(false);
  });
});
