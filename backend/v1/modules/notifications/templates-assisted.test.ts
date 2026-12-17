import { describe, expect, it } from 'bun:test';
import { renderNotification } from './templates.js';

// Every kind each code can carry (the services write these `kind` values). A new kind must be added here and in
// templates-assisted.ts, or the test for its code fails.
const KINDS: Record<string, string[]> = {
  'N-30': ['paid', 'payment_expired'],
  'N-31': ['assigned', 'reassigned'],
  'N-32': ['candidate_shared', 'viewing_scheduled', 'viewing_changed'],
  'N-33': ['completed', 'nothing_found', 'refunded', 'cancelled'],
  'N-35': ['assigned', 'reassigned', 'unassigned', 'outcome_rejected', 'search_cancelled', 'viewing_cancelled'],
  'N-36': ['paid_unassigned', 'unassigned_24h', 'refund_pending', 'dispute', 'orphan_payment', 'overdue'],
  'N-40': ['earning', 'reversal', 'adjustment', 'payout_recorded'],
  'N-41': ['visits_due'],
  'N-43': ['report_confirmed', 'report_rejected'],
  'N-44': ['reward_recorded'],
};

const payload = { amountKes: 1000, refundKes: 1000, retainedKes: 500, areaName: 'Kilimani', agentName: 'Wanjiru', title: 'Sunrise - 2BR', azkejaVerified: false,
  dueAt: '2026-12-24T09:00:00Z', scheduledFor: '2026-12-20T07:00:00Z', buildingName: 'Sunrise', spaceTypeName: '2BR', earningKind: 'assisted_search', reason: 'because', rewarded: true,
  count: 2, buildings: [{ name: 'Sunrise' }, { name: 'Moon' }] };

describe('assisted search notification templates (en and sw)', () => {
  for (const [code, kinds] of Object.entries(KINDS)) {
    it.each(kinds)(`${code} %s renders a title and body in both languages`, (kind) => {
      for (const lang of ['en', 'sw'] as const) {
        const { title, body } = renderNotification(code, { ...payload, kind }, lang);
        expect(title.length).toBeGreaterThan(5);
        expect(body.length).toBeGreaterThan(5);
        expect(`${title} ${body}`).not.toMatch(/undefined|null|\[object|\{|\}/);
        expect(title).not.toBe('You have a new notification');
      }
    });
  }

  it('tells the languages apart', () => {
    expect(renderNotification('N-33', { kind: 'nothing_found', refundKes: 1000, retainedKes: 500 }, 'en').title).toContain('Nothing found');
    expect(renderNotification('N-33', { kind: 'nothing_found', refundKes: 1000, retainedKes: 500 }, 'sw').title).toContain('Hakuna');
  });

  it('states whether a shared candidate is Azkeja-verified', () => {
    expect(renderNotification('N-32', { kind: 'candidate_shared', title: 'X', azkejaVerified: true }, 'en').body).toContain('Azkeja-verified');
    expect(renderNotification('N-32', { kind: 'candidate_shared', title: 'X', azkejaVerified: false }, 'en').body).toContain('Not Azkeja-verified');
  });

  it('formats amounts with a thousands separator and survives a bare payload', () => {
    expect(renderNotification('N-33', { kind: 'refunded', refundKes: 1500 }, 'en').title).toContain('KES 1,500');
    for (const code of Object.keys(KINDS)) expect(() => renderNotification(code, {}, 'en')).not.toThrow();
  });

  it('combines the visits-due list into one message', () => {
    const { body } = renderNotification('N-41', { kind: 'visits_due', count: 2, buildings: [{ name: 'Sunrise' }, { name: 'Moon' }] }, 'en');
    expect(body).toContain('2 buildings are due');
    expect(body).toContain('- Moon');
  });
});
