import { describe, expect, it } from 'bun:test';
import { averageOf } from './summary.js';
import { parseAdminReviewsQuery, encodeAdminCursor, parseModerationBody, parseReviewReportBody, parseSaveReviewBody } from './schemas.js';

describe('review average', () => {
  it('is null below the minimum and one decimal above', () => {
    expect(averageOf(9, 2, 3)).toBeNull();
    expect(averageOf(0, 0, 0)).toBeNull();
    expect(averageOf(14, 3, 3)).toBe(4.7);
    expect(averageOf(10, 3, 3)).toBe(3.3);
  });
});

describe('review schemas', () => {
  it('validates rating and body', () => {
    expect(parseSaveReviewBody({ rating: 5 })).toEqual({ rating: 5, body: null });
    expect(parseSaveReviewBody({ rating: 4, body: '  Quiet and clean building  ' })).toEqual({ rating: 4, body: 'Quiet and clean building' });
    for (const bad of [{}, { rating: 0 }, { rating: 6 }, { rating: 3.5 }, { rating: '3' }, { rating: 3, body: 'short' }, { rating: 3, body: 'x'.repeat(2001) }, { rating: 3, extra: 1 }]) {
      expect(() => parseSaveReviewBody(bad)).toThrow();
    }
  });

  it('accepts the review report reasons only', () => {
    expect(parseReviewReportBody({ reason: 'abusive' }).comment).toBeNull();
    expect(() => parseReviewReportBody({ reason: 'unavailable' })).toThrow();
  });

  it('asks for a reason when moderating', () => {
    expect(parseModerationBody({ reason: ' Names a person ' })).toEqual({ reason: 'Names a person' });
    expect(() => parseModerationBody({})).toThrow();
    expect(() => parseModerationBody({ reason: '  ' })).toThrow();
  });

  it('round-trips the admin cursor and rejects junk', () => {
    const id = '019363c8-1234-7000-8000-000000000001';
    const cursor = encodeAdminCursor({ open: 1, t: '2026-12-17 10:00:00.123456+00', id });
    expect(parseAdminReviewsQuery({ cursor }).cursor).toEqual({ open: 1, t: '2026-12-17 10:00:00.123456+00', id });
    expect(() => parseAdminReviewsQuery({ cursor: 'zzz' })).toThrow();
    expect(() => parseAdminReviewsQuery({ status: 'nope' })).toThrow();
    expect(parseAdminReviewsQuery({ reported: 'true', status: 'hidden' })).toMatchObject({ reported: true, status: 'hidden' });
  });
});
