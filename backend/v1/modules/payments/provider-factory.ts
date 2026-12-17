import type { Env } from '../../lib/http-config.js';
import { isStrictEnv } from '../../lib/http-config.js';
import { serviceUnavailable } from '../../lib/http-error.js';
import { createDarajaProvider, readDarajaConfig } from './daraja.js';
import { createFakeProvider } from './fake-provider.js';
import type { PaymentProvider } from './provider.js';

/**
 * `PAYMENTS_PROVIDER=daraja` is the real thing. Unset in development gives the fake that completes by
 * itself after 5 s (`onCallback` is the same code path as the HTTP callback). Elsewhere, unset gives
 * a fake that never answers on its own (tests drive it); staging and production without a provider refuse
 * to take money (503) instead of pretending.
 */
export function createProviderFromEnv(env: Env, onCallback: (body: unknown) => Promise<unknown>): PaymentProvider {
  const choice = (env.PAYMENTS_PROVIDER ?? '').trim();
  if (choice === 'daraja') return createDarajaProvider(readDarajaConfig(env));
  if (choice === 'fake') return createFakeProvider({ auto: { delayMs: 5000, onCallback } }).provider;
  if (isStrictEnv(env)) throw serviceUnavailable('Payments are not configured.', { code: 'PAYMENTS_UNAVAILABLE' });
  return createFakeProvider(env.NODE_ENV === 'development' ? { auto: { delayMs: 5000, onCallback } } : {}).provider;
}
