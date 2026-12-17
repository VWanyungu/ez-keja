import { describe, expect, it } from 'bun:test';
import { hasRoom } from './capacity.js';
import {
  normaliseKenyanMsisdn, parseAcceptBody, parseAdminCancelBody, parseCandidateBody, parseCapacityBody, parseCreateSearchBody, parseOutcomeBody,
  parsePermissionBody, parseTermsBody, parseTimeBody, parseUpdateSearchBody, parseViewingBody,
} from './schemas.js';
import { CLOSED_STATUSES, SEARCH_STATUSES, TRANSITIONS, canTransition } from './state.js';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const NOW = new Date('2026-12-17T10:00:00Z');

describe('assisted search state machine', () => {
  it('lists every status and only moves to known statuses', () => {
    for (const from of SEARCH_STATUSES) for (const to of TRANSITIONS[from]) expect(SEARCH_STATUSES).toContain(to);
  });

  it('allows the design transitions and nothing else out of the closed states', () => {
    expect(canTransition('draft', 'awaiting_payment')).toBe(true);
    expect(canTransition('awaiting_payment', 'paid')).toBe(true);
    expect(canTransition('paid', 'assigned')).toBe(true);
    expect(canTransition('assigned', 'searching')).toBe(true);
    expect(canTransition('searching', 'viewings_arranged')).toBe(true);
    expect(canTransition('viewings_arranged', 'completed')).toBe(true);
    expect(canTransition('searching', 'refund_pending')).toBe(true);
    expect(canTransition('refund_pending', 'refunded')).toBe(true);
    expect(canTransition('refund_pending', 'searching')).toBe(true);
    expect(canTransition('completed', 'refunded')).toBe(true);
    expect(canTransition('paid', 'cancelled')).toBe(true);
    // no skipping, no going back
    expect(canTransition('draft', 'paid')).toBe(false);
    expect(canTransition('paid', 'searching')).toBe(false);
    expect(canTransition('assigned', 'completed')).toBe(false);
    expect(canTransition('completed', 'cancelled')).toBe(false);
    expect(canTransition('refund_pending', 'cancelled')).toBe(false);
    for (const closed of ['refunded', 'cancelled'] as const) expect(TRANSITIONS[closed]).toEqual([]);
    expect(CLOSED_STATUSES).toEqual(['completed', 'refunded', 'cancelled']);
  });
});

describe('agent capacity maths', () => {
  it('has room only under both the open-search cap and the weekly minutes cap', () => {
    expect(hasRoom({ maxOpen: 3, open: 2, weeklyMinutesCap: 480, minutesThisWeek: 479 })).toBe(true);
    expect(hasRoom({ maxOpen: 3, open: 3, weeklyMinutesCap: 480, minutesThisWeek: 0 })).toBe(false);
    expect(hasRoom({ maxOpen: 3, open: 0, weeklyMinutesCap: 480, minutesThisWeek: 480 })).toBe(false);
  });
});

describe('request parsing', () => {
  it('normalises Kenyan mobile numbers to +254 and refuses others', () => {
    for (const ok of ['0712345678', '0112345678', '254712345678', '+254712345678', '+254 712 345 678']) expect(normaliseKenyanMsisdn(ok)).toMatch(/^\+254[17]\d{8}$/);
    for (const bad of ['0212345678', '+255712345678', '12345', undefined, 712345678]) expect(() => normaliseKenyanMsisdn(bad)).toThrow();
  });

  it('validates the requirements and refuses a past move-in date', () => {
    const base = { areaId: uuid(1), budgetKes: 25000, spaceCategoryId: uuid(2), moveInDate: '2027-01-05' };
    expect(parseCreateSearchBody(base, NOW)).toMatchObject({ budgetKes: 25000, notes: null });
    expect(() => parseCreateSearchBody({ ...base, moveInDate: '2026-12-16' }, NOW)).toThrow();
    expect(() => parseCreateSearchBody({ ...base, moveInDate: '2027-02-30' }, NOW)).toThrow();
    expect(() => parseCreateSearchBody({ ...base, budgetKes: 10 }, NOW)).toThrow();
    expect(() => parseCreateSearchBody({ ...base, extra: 1 }, NOW)).toThrow();
    expect(() => parseUpdateSearchBody({}, NOW)).toThrow();
  });

  it('needs the terms accepted explicitly', () => {
    expect(() => parseAcceptBody({ termsId: uuid(3), msisdn: '0712345678' })).toThrow(/Accept the terms/);
    expect(parseAcceptBody({ termsId: uuid(3), acceptRefundTerms: true, msisdn: '0712345678' }).msisdn).toBe('+254712345678');
  });

  it('keeps the nothing-found summary and the permission proof honest', () => {
    expect(() => parseOutcomeBody({ outcome: 'nothing_found', summary: 'too short' })).toThrow();
    expect(parseOutcomeBody({ outcome: 'nothing_found', summary: 'Searched five estates, nothing within budget.' }).outcome).toBe('nothing_found');
    expect(parseOutcomeBody({ outcome: 'found' }).summary).toBeNull();
    expect(() => parsePermissionBody({ status: 'granted' })).toThrow();
    expect(parsePermissionBody({ status: 'refused' }).fileId).toBeNull();
  });

  it('parses candidates, viewings, time and capacity', () => {
    expect(parseCandidateBody({ kind: 'listed', spaceTypeId: uuid(4) })).toEqual({ kind: 'listed', spaceTypeId: uuid(4) });
    expect(() => parseCandidateBody({ kind: 'unlisted', title: 'x' })).toThrow();
    expect(() => parseViewingBody({ candidateId: uuid(5), scheduledFor: '2026-12-01T10:00:00+03:00' }, () => NOW.getTime())).toThrow(/future/);
    expect(parseViewingBody({ candidateId: uuid(5), scheduledFor: '2026-12-20T10:00:00+03:00' }, () => NOW.getTime()).candidateId).toBe(uuid(5));
    expect(() => parseTimeBody({ minutes: 30, workedOn: '2026-12-18' }, NOW)).toThrow();
    expect(parseTimeBody({ minutes: 30, workedOn: '2026-12-17' }, NOW).minutes).toBe(30);
    expect(parseCapacityBody({ isActive: true }).maxOpen).toBeUndefined();
    expect(() => parseCapacityBody({ isActive: true, maxOpen: 0 })).toThrow();
  });

  it('refuses terms whose refund is not smaller than the price, and a cancel refund above zero is optional', () => {
    const terms = { version: 'v', priceKes: 1500, refundKes: 1000, maxViewings: 3, windowDays: 7, bodyEn: 'x'.repeat(30), bodySw: 'y'.repeat(30) };
    expect(parseTermsBody(terms).refundKes).toBe(1000);
    expect(() => parseTermsBody({ ...terms, refundKes: 1500 })).toThrow();
    expect(parseAdminCancelBody({ reason: 'duplicate search' }).refundKes).toBeNull();
    expect(parseAdminCancelBody({ reason: 'duplicate search', refundKes: 0 }).refundKes).toBe(0);
  });
});
