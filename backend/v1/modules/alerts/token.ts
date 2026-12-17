import { createHmac, timingSafeEqual } from 'node:crypto';
import { getAuthSecret } from '../../lib/auth-secret.js';

/**
 * Unsubscribe token (design 03 section 2.2): `HMAC-SHA256(auth secret, 'alert:' + alertId)`, stateless, so there is
 * nothing to store or to erase. It only ever switches an alert OFF, so it needs no expiry.
 */
export const alertToken = (alertId: string): string => createHmac('sha256', getAuthSecret()).update(`alert:${alertId}`).digest('base64url');

export function verifyAlertToken(alertId: string, token: string): boolean {
  const expected = Buffer.from(alertToken(alertId));
  const given = Buffer.from(token);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

const frontend = (): string => (process.env.FRONTEND_URL ?? 'http://localhost:5173').replace(/\/+$/, '');
export const manageUrl = (): string => `${frontend()}/alerts`;
export const unsubscribeUrl = (alertId: string): string => `${frontend()}/alerts/unsubscribe?alert=${alertId}&token=${alertToken(alertId)}`;
