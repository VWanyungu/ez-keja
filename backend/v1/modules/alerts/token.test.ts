import { describe, expect, it } from 'bun:test';
import { alertToken, unsubscribeUrl, verifyAlertToken } from './token.js';

const id = '019363c8-1234-7000-8000-000000000001';

describe('alert unsubscribe token', () => {
  it('verifies its own token and nothing else', () => {
    expect(verifyAlertToken(id, alertToken(id))).toBe(true);
    expect(verifyAlertToken(id, alertToken('019363c8-1234-7000-8000-000000000002'))).toBe(false);
    expect(verifyAlertToken(id, '')).toBe(false);
    expect(verifyAlertToken(id, `${alertToken(id)}x`)).toBe(false);
  });

  it('is stable and appears in the link', () => {
    expect(alertToken(id)).toBe(alertToken(id));
    expect(unsubscribeUrl(id)).toContain(`alert=${id}&token=${alertToken(id)}`);
  });
});
