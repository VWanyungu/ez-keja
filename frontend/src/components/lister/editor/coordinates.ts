export interface Point {
  lat: number;
  lng: number;
}

export type Axis = 'lat' | 'lng';

const LIMIT: Record<Axis, number> = { lat: 90, lng: 180 };
const DECIMALS = 1e6;

/** Six decimals is about ten centimetres, which is as exact as a pin needs to be. */
export const roundCoordinate = (n: number) => Math.round(n * DECIMALS) / DECIMALS;

export type ParsedCoordinate = { ok: true; value: number | null } | { ok: false; error: 'invalid' | 'range' };

/** Typed text to a coordinate: empty is "not set" (null), a comma counts as a decimal point, extra decimals are rounded off. */
export function parseCoordinate(text: string, axis: Axis): ParsedCoordinate {
  const clean = text.trim().replace(',', '.');
  if (clean === '') return { ok: true, value: null };
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(clean)) return { ok: false, error: 'invalid' };
  const value = roundCoordinate(Number(clean));
  return Math.abs(value) > LIMIT[axis] ? { ok: false, error: 'range' } : { ok: true, value };
}

/** A coordinate as the text of an input: at most six decimals, no trailing zeros. */
export const formatCoordinate = (value: number | null) => (value === null ? '' : String(roundCoordinate(value)));

/** True when the text already says `value`, so typing "36." or "-1.30" is not rewritten under the user. */
export function textMatches(text: string, axis: Axis, value: number | null): boolean {
  const parsed = parseCoordinate(text, axis);
  return parsed.ok ? parsed.value === value : value === null;
}
