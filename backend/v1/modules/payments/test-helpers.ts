import { getBaseUrl } from '../search/search-fixtures.js';
import { createFakeProvider } from './fake-provider.js';
import { setPaymentsProvider } from './service.js';

export const TEST_CALLBACK_SECRET = 'test-callback-secret-0123456789abcdef';

/** Installs a fresh in-memory provider (no timers) and the callback secret; returns the fake to drive. */
export function useFakeProvider() {
  process.env.MPESA_CALLBACK_SECRET = TEST_CALLBACK_SECRET;
  delete process.env.MPESA_CALLBACK_IP_ALLOWLIST;
  delete process.env.MPESA_VERIFY_WITH_QUERY;
  const fake = createFakeProvider();
  setPaymentsProvider(fake.provider);
  return fake;
}

/** POSTs a Daraja-shaped body to the callback URL of the running test app, with no `api-v` header (like Safaricom). */
export async function postCallback(body: unknown, secret: string = TEST_CALLBACK_SECRET): Promise<{ status: number; body: unknown }> {
  const res = await fetch(`${getBaseUrl()}/payments/mpesa/callback/${secret}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}
