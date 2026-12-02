import { describe, expect, it } from 'vitest';
import { daysSince, freshnessOf, timeAgo } from './dates';

const NOW = Date.parse('2026-06-10T12:00:00Z');
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const DAY = 86_400_000;

describe('freshnessOf', () => {
  it('is fresh up to 7 days, outdated after, and not applicable when fully let', () => {
    expect(freshnessOf({ vacantCount: 2, lastConfirmedAt: ago(7 * DAY) }, NOW)).toBe('fresh');
    expect(freshnessOf({ vacantCount: 2, lastConfirmedAt: ago(8 * DAY) }, NOW)).toBe('may_be_outdated');
    expect(freshnessOf({ vacantCount: 0, lastConfirmedAt: ago(30 * DAY) }, NOW)).toBe('not_applicable');
  });

  it('counts whole days and never goes negative', () => {
    expect(daysSince(ago(3.5 * DAY), NOW)).toBe(3);
    expect(daysSince(ago(-DAY), NOW)).toBe(0);
  });
});

describe('timeAgo', () => {
  it('speaks in minutes, hours and days', () => {
    expect(timeAgo(ago(2 * 60_000), 'en', NOW)).toBe('2 minutes ago');
    expect(timeAgo(ago(3 * 3_600_000), 'en', NOW)).toBe('3 hours ago');
    expect(timeAgo(ago(2 * DAY), 'en', NOW)).toBe('2 days ago');
  });
});
