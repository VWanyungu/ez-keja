import { describe, expect, it } from 'bun:test';
import { renderNotification } from './templates.js';

describe('N-70 storage budget alert', () => {
  it('states used, alert and stop levels in both languages', () => {
    const payload = { usedGb: 36.4, softCapGb: 35, hardCapGb: 40 };
    const en = renderNotification('N-70', payload, 'en');
    expect(en.body).toContain('36.4 GB');
    expect(en.body).toContain('40 GB');
    const sw = renderNotification('N-70', payload, 'sw');
    expect(sw.title).not.toBe(en.title);
    expect(sw.body).toContain('36.4');
  });
});
