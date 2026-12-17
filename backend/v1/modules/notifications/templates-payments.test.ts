import { describe, expect, it } from 'bun:test';
import { PAYMENT_TEMPLATES } from './templates-payments.js';
import { renderNotification } from './templates.js';

describe('payment notification templates (N-20 to N-24)', () => {
  it('defines exactly the five codes', () => {
    expect(Object.keys(PAYMENT_TEMPLATES).sort()).toEqual(['N-20', 'N-21', 'N-22', 'N-23', 'N-24']);
  });

  it.each(['en', 'sw'] as const)('renders every code in %s with a title and body, never a raw key', (lang) => {
    const payloads: Record<string, Record<string, unknown>> = {
      'N-20': { amountKes: 200, receipt: 'ABC123', expiresAt: '2026-12-31T09:00:00.000Z', extended: false },
      'N-21': { expiresAt: '2026-12-31T09:00:00.000Z' },
      'N-22': { purpose: 'pass', amountKes: 200, failureCode: 'cancelled' },
      'N-23': { purpose: 'pass', amountKes: 200 },
      'N-24': { kind: 'invariants', count: 3 },
    };
    for (const [code, payload] of Object.entries(payloads)) {
      const out = renderNotification(code, payload, lang);
      expect(out.title.length, code).toBeGreaterThan(5);
      expect(out.body.length, code).toBeGreaterThan(5);
      expect(`${out.title}${out.body}`, code).not.toContain('undefined');
      expect(`${out.title}${out.body}`, code).not.toContain('[object');
    }
  });

  it('shows the receipt, the new end date (EAT) and extension wording on N-20', () => {
    const out = renderNotification('N-20', { amountKes: 200, receipt: 'ABC123', expiresAt: '2026-12-31T09:00:00.000Z', extended: true }, 'en');
    expect(out.body).toContain('KES 200');
    expect(out.body).toContain('ABC123');
    expect(out.body).toContain('2026-12-31 12:00 (EAT)');
    expect(out.body).toContain('extended');
  });

  it('explains the failure reason and that nothing was charged on N-22', () => {
    const out = renderNotification('N-22', { purpose: 'pass', amountKes: 200, failureCode: 'insufficient_funds' }, 'en');
    expect(out.body).toContain('balance was too low');
    expect(out.body).toContain('Nothing was charged');
  });

  it('copes with a bare payload', () => {
    for (const code of Object.keys(PAYMENT_TEMPLATES)) expect(renderNotification(code, {}, 'en').title).not.toBe('');
  });
});
