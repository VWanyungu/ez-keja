import { randomBytes } from 'node:crypto';
import { type InitiateInput, type PaymentProvider, type QueryResult, ProviderRejectedError, parseStkCallback } from './provider.js';

export type FakeOutcome = 'success' | 'cancelled' | 'insufficient_funds' | 'wrong_pin' | 'timeout';
const RESULT: Record<FakeOutcome, { code: number; desc: string }> = {
  success: { code: 0, desc: 'The service request is processed successfully.' },
  cancelled: { code: 1032, desc: 'Request cancelled by user' },
  insufficient_funds: { code: 1, desc: 'The balance is insufficient for the transaction' },
  wrong_pin: { code: 2001, desc: 'The initiator information is invalid.' },
  timeout: { code: 1037, desc: 'DS timeout user cannot be reached' },
};

export interface FakePush extends InitiateInput {
  checkoutRequestId: string;
  merchantRequestId: string;
}

export interface FakeProviderOptions {
  /** Development: complete by itself after `delayMs`, by msisdn suffix (...0000 cancelled, ...1111 insufficient funds, ...9999 never answers, else success). */
  auto?: { delayMs: number; onCallback: (body: unknown) => Promise<unknown> | void };
}

/** Mirrors fake-cloudinary.ts: an in-memory Daraja for tests and development. */
export function createFakeProvider(options: FakeProviderOptions = {}) {
  const pushes: FakePush[] = [];
  const queries = new Map<string, QueryResult>();
  let next: 'ok' | 'reject' | 'timeout' = 'ok';
  let counter = 0;

  function callbackBody(push: FakePush, outcome: FakeOutcome, opts: { amount?: number } = {}) {
    const { code, desc } = RESULT[outcome];
    return {
      Body: {
        stkCallback: {
          MerchantRequestID: push.merchantRequestId,
          CheckoutRequestID: push.checkoutRequestId,
          ResultCode: code,
          ResultDesc: desc,
          ...(code === 0
            ? {
                CallbackMetadata: {
                  Item: [
                    { Name: 'Amount', Value: opts.amount ?? push.amountKes },
                    { Name: 'MpesaReceiptNumber', Value: `FAKE${randomBytes(4).toString('hex').toUpperCase()}` },
                    { Name: 'TransactionDate', Value: 20261219102115 },
                    { Name: 'PhoneNumber', Value: Number(push.msisdn.replace('+', '')) },
                  ],
                },
              }
            : {}),
        },
      },
    };
  }

  /** The Daraja-shaped callback body for a charge, and (unless `queryAgrees: false`) the STK query now says the same. */
  function complete(checkoutRequestId: string, outcome: FakeOutcome, opts: { amount?: number; queryAgrees?: boolean } = {}) {
    const push = pushes.find((p) => p.checkoutRequestId === checkoutRequestId);
    if (!push) throw new Error(`fake provider: unknown checkout id ${checkoutRequestId}`);
    if (opts.queryAgrees !== false) {
      queries.set(checkoutRequestId, {
        state: outcome === 'success' ? 'success' : 'failed',
        resultCode: RESULT[outcome].code,
        resultDesc: RESULT[outcome].desc,
      });
    }
    return callbackBody(push, outcome, opts);
  }

  const provider: PaymentProvider = {
    name: 'fake',
    async initiate(input) {
      const mode = next;
      next = 'ok';
      if (mode === 'reject') throw new ProviderRejectedError('Fake provider refused the request', 'fake.rejected');
      if (mode === 'timeout') throw new Error('Fake provider timed out');
      counter += 1;
      const push: FakePush = {
        ...input,
        checkoutRequestId: `ws_CO_FAKE_${Date.now()}_${counter}`,
        merchantRequestId: `fake-mr-${counter}`,
      };
      pushes.push(push);
      if (options.auto) {
        const suffix = input.msisdn.slice(-4);
        const outcome: FakeOutcome | null = suffix === '9999' ? null : suffix === '0000' ? 'cancelled' : suffix === '1111' ? 'insufficient_funds' : 'success';
        if (outcome) {
          const { delayMs, onCallback } = options.auto;
          setTimeout(() => {
            void Promise.resolve(onCallback(complete(push.checkoutRequestId, outcome))).catch((err) => console.error('fake payment callback failed', err));
          }, delayMs).unref();
        }
      }
      return { merchantRequestId: push.merchantRequestId, checkoutRequestId: push.checkoutRequestId };
    },
    async query(checkoutRequestId) {
      return queries.get(checkoutRequestId) ?? { state: 'processing', resultCode: null, resultDesc: null };
    },
    parseCallback: parseStkCallback,
  };

  return {
    provider,
    pushes,
    complete,
    /** Forces what the STK query answers (for a lost callback, or a callback the query does not confirm). */
    setQuery: (checkoutRequestId: string, state: QueryResult['state'], resultCode: number | null = state === 'success' ? 0 : null) =>
      queries.set(checkoutRequestId, { state, resultCode, resultDesc: null }),
    /** The next `initiate` is refused by the provider ('reject') or never answers ('timeout'). */
    failNext: (mode: 'reject' | 'timeout') => {
      next = mode;
    },
  };
}
