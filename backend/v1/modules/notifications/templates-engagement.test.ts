import { describe, expect, it } from 'bun:test';
import { renderNotification } from './templates.js';

describe('engagement templates (N-50 to N-53)', () => {
  it('N-50 lists units and the unsubscribe link, in both languages', () => {
    const payload = {
      units: [{ spaceTypeName: 'Bedsitter', buildingName: 'Acacia', areaName: 'Ngong', rentAmount: 12000, currencyCode: 'KES' }],
      manageUrl: 'https://x.test/alerts',
      unsubscribe: [{ alertId: 'a', url: 'https://x.test/alerts/unsubscribe?alert=a&token=t' }],
    };
    const en = renderNotification('N-50', payload, 'en');
    expect(en.title).toBe('A new vacancy matches your alert');
    expect(en.body).toContain('Bedsitter at Acacia, Ngong (KES 12,000)');
    expect(en.body).toContain('token=t');
    expect(renderNotification('N-50', payload, 'sw').title).toContain('Nafasi mpya');
  });

  it('N-51 says hidden with the reason, or restored', () => {
    expect(renderNotification('N-51', { kind: 'hidden', buildingName: 'Acacia', reason: 'Abusive' }, 'en').body).toContain('Reason: Abusive');
    expect(renderNotification('N-51', { kind: 'restored', buildingName: 'Acacia' }, 'en').title).toContain('restored');
  });

  it('N-52 names the campaign or placement and its end date', () => {
    expect(renderNotification('N-52', { subject: 'placement', name: 'Acacia', endsOn: '2027-01-05' }, 'en').title).toBe('Featured placement "Acacia" ends on 2027-01-05');
  });

  it('N-53 renders each kind and never shows a raw key', () => {
    const base = { buildingName: 'Acacia', spaceTypeName: 'Bedsitter', slotStart: '2027-01-05T07:00:00.000Z' };
    expect(renderNotification('N-53', { ...base, kind: 'booked' }, 'en').title).toBe('Viewing booked: Bedsitter at Acacia at 2027-01-05 10:00 (EAT)');
    expect(renderNotification('N-53', { ...base, kind: 'reminder' }, 'sw').title).toContain('Ukumbusho');
    expect(renderNotification('N-53', { ...base, kind: 'session_cancelled', reason: 'Rain' }, 'en').body).toContain('Reason: Rain');
    expect(renderNotification('N-53', { ...base, kind: 'no_show' }, 'en').title).toContain('missed');
  });
});
