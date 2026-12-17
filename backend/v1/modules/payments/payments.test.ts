import { describe, expect, it } from 'bun:test';
import { buildStkPushBody, createDarajaProvider, darajaPassword, darajaTimestamp, readDarajaConfig, type DarajaConfig } from './daraja.js';
import { createFakeProvider } from './fake-provider.js';
import { maskMsisdn, maskPayload, normaliseMsisdn } from './msisdn.js';
import { failureCodeFor, ProviderRejectedError, parseStkCallback } from './provider.js';
import { parseCsv, readStatement, samePayer } from './reconcile.js';
import { secretMatches } from './callback-routes.js';
import { parseAdminChargesQuery, parseRefundBody, parseStatementBody } from './schemas.js';
import { remainingDays } from '../passes/service.js';
import { parseGrantBody, parsePurchaseBody } from '../passes/schemas.js';

describe('normaliseMsisdn', () => {
  it('accepts 07xx, 01xx, +254 and 254 forms', () => {
    for (const [raw, want] of [['0712345678', '+254712345678'], ['0112345678', '+254112345678'], ['+254712345678', '+254712345678'], ['254712345678', '+254712345678'], ['0712 345 678', '+254712345678'], ['0712-345-678', '+254712345678']]) {
      expect(normaliseMsisdn(raw)).toBe(want as string);
    }
  });
  it('refuses anything else with INVALID_MSISDN', () => {
    for (const raw of ['', '12345', '0212345678', '+255712345678', '07123456789', 'abc', 7, null, undefined]) {
      expect(() => normaliseMsisdn(raw)).toThrow(expect.objectContaining({ status: 400, code: 'INVALID_MSISDN' }));
    }
  });
  it('masks numbers, also inside Daraja metadata items', () => {
    expect(maskMsisdn('+254712345678')).toBe('+254******678');
    const masked = JSON.stringify(maskPayload({ msisdn: '+254712345678', Body: { Item: [{ Name: 'PhoneNumber', Value: 254712345678 }, { Name: 'Amount', Value: 200 }] } }));
    expect(masked).not.toContain('254712345678');
    expect(masked).toContain('"Value":200');
  });
});

describe('Daraja request building', () => {
  const cfg: DarajaConfig = { env: 'sandbox', consumerKey: 'k', consumerSecret: 's', shortcode: '174379', passkey: 'pk', transactionType: 'CustomerBuyGoodsOnline', partyB: '5555', callbackUrl: 'https://x.test/payments/mpesa/callback/sec' };
  it('password is base64(shortcode + passkey + timestamp); timestamp is Nairobi time', () => {
    expect(Buffer.from(darajaPassword('174379', 'pk', '20261219120000'), 'base64').toString()).toBe('174379pk20261219120000');
    expect(darajaTimestamp(new Date('2026-12-19T09:00:05Z'))).toBe('20261219120005');
  });
  it('builds the STK push body with whole shillings, trimmed text and the till as PartyB', () => {
    const body = buildStkPushBody(cfg, { chargeId: 'c', amountKes: 200, msisdn: '+254712345678', accountRef: 'ABCDEFGHIJKLMNOP', description: 'Azkeja pass for you' }, '20261219120000');
    expect(body).toMatchObject({ BusinessShortCode: '174379', TransactionType: 'CustomerBuyGoodsOnline', Amount: 200, PartyA: '254712345678', PartyB: '5555', PhoneNumber: '254712345678', CallBackURL: cfg.callbackUrl, Timestamp: '20261219120000' });
    expect((body.AccountReference as string).length).toBe(12);
    expect((body.TransactionDesc as string).length).toBe(13);
  });
  it('reads the config from the environment (party B defaults to the shortcode, callback URL carries the secret)', () => {
    const c = readDarajaConfig({ MPESA_ENV: 'production', MPESA_SHORTCODE: '123', MPESA_CALLBACK_BASE_URL: 'https://api.x.ke/', MPESA_CALLBACK_SECRET: 'abc' });
    expect(c).toMatchObject({ env: 'production', partyB: '123', transactionType: 'CustomerBuyGoodsOnline', callbackUrl: 'https://api.x.ke/payments/mpesa/callback/abc' });
  });
});

describe('Daraja provider over an injected fetch', () => {
  const cfg: DarajaConfig = { env: 'sandbox', consumerKey: 'k', consumerSecret: 's', shortcode: '174379', passkey: 'pk', transactionType: 'CustomerPayBillOnline', partyB: '174379', callbackUrl: 'https://x.test/cb' };
  const input = { chargeId: 'c', amountKes: 200, msisdn: '+254712345678', accountRef: 'ref', description: 'Azkeja' };
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  function harness(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchFn = async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      if (url.includes('/oauth/')) return json(200, { access_token: 'tok', expires_in: '3599' });
      return handler(url, init);
    };
    return { calls, provider: createDarajaProvider(cfg, fetchFn) };
  }

  it('fetches a token once, caches it, and posts to the sandbox endpoints', async () => {
    const { calls, provider } = harness(() => json(200, { MerchantRequestID: 'm1', CheckoutRequestID: 'ws_1', ResponseCode: '0' }));
    expect(await provider.initiate(input)).toEqual({ merchantRequestId: 'm1', checkoutRequestId: 'ws_1' });
    await provider.initiate(input);
    expect(calls.filter((c) => c.url.includes('/oauth/'))).toHaveLength(1);
    expect(calls[1]!.url).toBe('https://sandbox.safaricom.co.ke/mpesa/stkpush/v1/processrequest');
    expect((calls[1]!.init!.headers as Record<string, string>).authorization).toBe('Bearer tok');
  });

  it('a 4xx or a non-zero ResponseCode is a definitive refusal; a 5xx is unconfirmed', async () => {
    const refused = harness(() => json(400, { errorCode: '400.002.02', errorMessage: 'Bad Request - Invalid PhoneNumber' }));
    await expect(refused.provider.initiate(input)).rejects.toBeInstanceOf(ProviderRejectedError);
    const nonZero = harness(() => json(200, { ResponseCode: '1', ResponseDescription: 'nope' }));
    await expect(nonZero.provider.initiate(input)).rejects.toBeInstanceOf(ProviderRejectedError);
    const flaky = harness(() => json(503, { errorMessage: 'busy' }));
    const err = await flaky.provider.initiate(input).catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(ProviderRejectedError);
  });

  it('maps the STK query: 0 success, other codes failed, errors and "still processing" never terminal', async () => {
    const answer = (status: number, body: unknown) => harness(() => json(status, body)).provider.query('ws_1');
    expect(await answer(200, { ResponseCode: '0', ResultCode: '0', ResultDesc: 'ok' })).toMatchObject({ state: 'success', resultCode: 0 });
    expect(await answer(200, { ResultCode: '1032', ResultDesc: 'cancelled' })).toMatchObject({ state: 'failed', resultCode: 1032 });
    expect(await answer(500, { errorCode: '500.001.1001', errorMessage: 'The transaction is being processed' })).toMatchObject({ state: 'processing' });
    expect(await answer(200, { ResultCode: '4999', ResultDesc: 'still under processing' })).toMatchObject({ state: 'processing' });
    expect(await answer(200, {})).toMatchObject({ state: 'processing' });
  });

  it('refreshes an expired token once on a 401', async () => {
    let first = true;
    const { calls, provider } = harness(() => {
      if (first) { first = false; return json(401, { errorMessage: 'Invalid Access Token' }); }
      return json(200, { MerchantRequestID: 'm', CheckoutRequestID: 'ws', ResponseCode: '0' });
    });
    expect((await provider.initiate(input)).checkoutRequestId).toBe('ws');
    expect(calls.filter((c) => c.url.includes('/oauth/'))).toHaveLength(2);
  });
});

describe('callback parsing and failure codes', () => {
  const success = (items: unknown[] = [{ Name: 'Amount', Value: 200 }, { Name: 'MpesaReceiptNumber', Value: 'NLJ7RT61SV' }, { Name: 'TransactionDate', Value: 20261219102115 }, { Name: 'PhoneNumber', Value: 254712345678 }]) => ({
    Body: { stkCallback: { MerchantRequestID: 'm', CheckoutRequestID: 'ws_1', ResultCode: 0, ResultDesc: 'ok', CallbackMetadata: { Item: items } } },
  });
  it('reads a success: amount, receipt, time in Nairobi time, payer', () => {
    expect(parseStkCallback(success())).toMatchObject({ checkoutRequestId: 'ws_1', resultCode: 0, receipt: 'NLJ7RT61SV', amount: 200, msisdn: '+254712345678' });
    expect(parseStkCallback(success())!.paidAt!.toISOString()).toBe('2026-12-19T07:21:15.000Z');
  });
  it('reads a failure without metadata, and a string ResultCode', () => {
    const body = { Body: { stkCallback: { MerchantRequestID: 'm', CheckoutRequestID: 'ws_2', ResultCode: '1032', ResultDesc: 'Request cancelled by user' } } };
    expect(parseStkCallback(body)).toMatchObject({ resultCode: 1032, receipt: null, amount: null, paidAt: null });
  });
  it('returns null for anything malformed', () => {
    for (const bad of [null, undefined, 'x', {}, { Body: {} }, { Body: { stkCallback: {} } }, { Body: { stkCallback: { CheckoutRequestID: 'a' } } }, { Body: { stkCallback: { CheckoutRequestID: 'a', ResultCode: 'abc' } } }]) {
      expect(parseStkCallback(bad)).toBeNull();
    }
  });
  it('maps result codes', () => {
    expect([1032, 1, 2001, 1037, 1019, null].map(failureCodeFor)).toEqual(['cancelled', 'insufficient_funds', 'wrong_pin', 'timeout', 'other', 'other']);
  });
});

describe('fake provider', () => {
  it('records pushes, answers queries from what complete() or setQuery() set, and builds Daraja-shaped callbacks', async () => {
    const fake = createFakeProvider();
    const { checkoutRequestId } = await fake.provider.initiate({ chargeId: 'c', amountKes: 200, msisdn: '+254712345678', accountRef: 'r', description: 'd' });
    expect(fake.pushes).toHaveLength(1);
    expect(await fake.provider.query(checkoutRequestId)).toMatchObject({ state: 'processing' });
    const body = fake.complete(checkoutRequestId, 'success');
    expect(fake.provider.parseCallback(body)).toMatchObject({ resultCode: 0, amount: 200 });
    expect(await fake.provider.query(checkoutRequestId)).toMatchObject({ state: 'success' });
    fake.setQuery(checkoutRequestId, 'failed', 1032);
    expect(await fake.provider.query(checkoutRequestId)).toMatchObject({ state: 'failed', resultCode: 1032 });
    fake.failNext('reject');
    await expect(fake.provider.initiate({ chargeId: 'c', amountKes: 1, msisdn: '+254712345678', accountRef: 'r', description: 'd' })).rejects.toBeInstanceOf(ProviderRejectedError);
  });

  it('development mode completes by itself by msisdn suffix', async () => {
    const seen: unknown[] = [];
    const fake = createFakeProvider({ auto: { delayMs: 5, onCallback: (b) => { seen.push(b); } } });
    const push = (msisdn: string) => fake.provider.initiate({ chargeId: 'c', amountKes: 200, msisdn, accountRef: 'r', description: 'd' });
    await push('+254712340001');
    await push('+254712340000');
    await push('+254712341111');
    await push('+254712349999');
    await Bun.sleep(40);
    expect(seen.map((b) => (b as { Body: { stkCallback: { ResultCode: number } } }).Body.stkCallback.ResultCode)).toEqual([0, 1032, 1]); // ...9999 never answers
  });
});

describe('callback secret', () => {
  it('compares in constant time and never matches an unset secret', () => {
    expect(secretMatches('abc', 'abc')).toBe(true);
    expect(secretMatches('abd', 'abc')).toBe(false);
    expect(secretMatches('', '')).toBe(false);
    expect(secretMatches('abc', undefined)).toBe(false);
  });
});

describe('statement reconciliation helpers', () => {
  it('parses RFC 4180 CSV with quotes and CRLF', () => {
    expect(parseCsv('a,b\r\n"x,y","he said ""hi"""\r\n\r\nlast,row')).toEqual([['a', 'b'], ['x,y', 'he said "hi"'], ['last', 'row']]);
  });
  it('reads credit rows only, whatever the header spelling, with thousands separators', () => {
    const rows = readStatement('Some title\nReceipt No.,Completion Time,Details,Paid In,Withdrawn\nR1,2026-12-19 10:00:00,from 254700000001,"1,200.00",\nR2,2026-12-19 10:01:00,to x,,300\n,,,\n');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ receipt: 'R1', amountKes: 1200 });
    expect(rows[0]!.at!.toISOString()).toBe('2026-12-19T07:00:00.000Z');
    expect(() => readStatement('a,b\n1,2')).toThrow(expect.objectContaining({ code: 'CSV_NO_RECEIPT_COLUMN' }));
  });
  it('matches the payer by the 9-digit tail, masked digits matching anything', () => {
    expect(samePayer('+254712345678', 'Customer Payment from 254712345678 - Jane')).toBe(true);
    expect(samePayer('+254712345678', '2547*****678 - Jane')).toBe(true);
    expect(samePayer('+254712345678', '254799999999')).toBe(false);
    expect(samePayer('erased', '254712345678')).toBe(false);
  });
});

describe('request schemas', () => {
  it('purchase takes only msisdn', () => {
    expect(parsePurchaseBody({ msisdn: '0712345678' })).toEqual({ msisdn: '+254712345678' });
    expect(() => parsePurchaseBody({ msisdn: '0712345678', amountKes: 1 })).toThrow();
    expect(() => parsePurchaseBody(undefined)).toThrow();
  });
  it('grant and refund bodies are validated', () => {
    expect(() => parseGrantBody({ userId: 'x', days: 7, reason: 'abc' })).toThrow();
    expect(() => parseGrantBody({ userId: '019363c8-1234-7000-8000-0000000000b1', days: 366, reason: 'abc' })).toThrow();
    expect(parseRefundBody({ amountKes: 50, reason: 'Goodwill' })).toEqual({ amountKes: 50, reason: 'Goodwill' });
    expect(() => parseRefundBody({ amountKes: 1.5, reason: 'Goodwill' })).toThrow();
    expect(() => parseRefundBody({ amountKes: 5, reason: 'no' })).toThrow();
  });
  it('statement body: raw text or { csv }, not empty, not huge', () => {
    expect(parseStatementBody('a,b')).toBe('a,b');
    expect(parseStatementBody({ csv: 'a,b' })).toBe('a,b');
    expect(() => parseStatementBody('  ')).toThrow();
    expect(() => parseStatementBody({})).toThrow();
    expect(() => parseStatementBody('x'.repeat(2_000_001))).toThrow();
  });
  it('admin charge filters', () => {
    expect(parseAdminChargesQuery({ status: 'pending' })).toMatchObject({ status: 'pending', purpose: null, limit: 25 });
    expect(() => parseAdminChargesQuery({ status: 'x' })).toThrow();
    expect(() => parseAdminChargesQuery({ nope: '1' })).toThrow();
    expect(() => parseAdminChargesQuery({ from: 'yesterday-ish' })).toThrow();
  });
});

describe('pass extension arithmetic', () => {
  const now = new Date('2026-12-19T00:00:00Z');
  it('counts days remaining on the chain, zero when there is none or it ended', () => {
    expect(remainingDays(null, now)).toBe(0);
    expect(remainingDays(new Date('2026-12-18T00:00:00Z'), now)).toBe(0);
    expect(remainingDays(new Date('2026-12-26T12:00:00Z'), now)).toBe(7.5);
    expect(remainingDays(new Date('2027-01-02T00:00:00Z'), now)).toBe(14);
  });
});
