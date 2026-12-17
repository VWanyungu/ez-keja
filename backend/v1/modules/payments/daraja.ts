import { type InitiateInput, type PaymentProvider, type QueryResult, ProviderRejectedError, parseStkCallback } from './provider.js';
import type { Env } from '../../lib/http-config.js';

/**
 * M-Pesa Express (STK Push) over Daraja. Endpoints and fields as documented by Safaricom and cross-checked
 * against public SDK documentation (see the Implementation notes in design 01: the official portal could not
 * be fetched, so the STK query path, the OAuth path and the production host are from memory and unverified).
 * `fetch` is injectable like the Cloudinary client, so tests never reach Safaricom.
 */
export interface DarajaConfig {
  env: 'sandbox' | 'production';
  consumerKey: string;
  consumerSecret: string;
  shortcode: string;
  passkey: string;
  transactionType: 'CustomerPayBillOnline' | 'CustomerBuyGoodsOnline';
  partyB: string;
  callbackUrl: string;
}

const HOSTS = { sandbox: 'https://sandbox.safaricom.co.ke', production: 'https://api.safaricom.co.ke' } as const;
/** ResultCode Safaricom uses for "still being processed" (unverified); never terminal. */
const STILL_PROCESSING = 4999;

export function readDarajaConfig(env: Env = process.env): DarajaConfig {
  const get = (n: string): string => (env[n] ?? '').trim();
  const shortcode = get('MPESA_SHORTCODE');
  return {
    env: get('MPESA_ENV') === 'production' ? 'production' : 'sandbox',
    consumerKey: get('MPESA_CONSUMER_KEY'),
    consumerSecret: get('MPESA_CONSUMER_SECRET'),
    shortcode,
    passkey: get('MPESA_PASSKEY'),
    transactionType: get('MPESA_TRANSACTION_TYPE') === 'CustomerPayBillOnline' ? 'CustomerPayBillOnline' : 'CustomerBuyGoodsOnline',
    partyB: get('MPESA_PARTY_B') || shortcode,
    callbackUrl: `${get('MPESA_CALLBACK_BASE_URL').replace(/\/+$/, '')}/payments/mpesa/callback/${get('MPESA_CALLBACK_SECRET')}`,
  };
}

/** `yyyyMMddHHmmss` in Nairobi time (UTC+3, no daylight saving). */
export const darajaTimestamp = (now: Date = new Date()): string => new Date(now.getTime() + 3 * 3_600_000).toISOString().replace(/\D/g, '').slice(0, 14);

/** base64(shortcode + passkey + timestamp) */
export const darajaPassword = (shortcode: string, passkey: string, timestamp: string): string => Buffer.from(`${shortcode}${passkey}${timestamp}`).toString('base64');

export function buildStkPushBody(cfg: DarajaConfig, i: InitiateInput, timestamp: string): Record<string, unknown> {
  const phone = i.msisdn.replace(/^\+/, '');
  return {
    BusinessShortCode: cfg.shortcode,
    Password: darajaPassword(cfg.shortcode, cfg.passkey, timestamp),
    Timestamp: timestamp,
    TransactionType: cfg.transactionType,
    Amount: i.amountKes,
    PartyA: phone,
    PartyB: cfg.partyB,
    PhoneNumber: phone,
    CallBackURL: cfg.callbackUrl,
    AccountReference: i.accountRef.slice(0, 12),
    TransactionDesc: i.description.slice(0, 13),
  };
}

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export function createDarajaProvider(cfg: DarajaConfig, fetchFn: FetchFn = fetch, now: () => Date = () => new Date()): PaymentProvider {
  const host = HOSTS[cfg.env];
  let token: { value: string; expiresAt: number } | null = null;

  async function accessToken(force = false): Promise<string> {
    if (!force && token && token.expiresAt > now().getTime()) return token.value;
    const basic = Buffer.from(`${cfg.consumerKey}:${cfg.consumerSecret}`).toString('base64');
    const res = await fetchFn(`${host}/oauth/v1/generate?grant_type=client_credentials`, { headers: { authorization: `Basic ${basic}` } });
    const json = (await res.json().catch(() => null)) as { access_token?: string; expires_in?: string | number } | null;
    if (!res.ok || !json?.access_token) throw new Error(`Daraja OAuth failed (${res.status})`);
    token = { value: json.access_token, expiresAt: now().getTime() + Math.max(60, Number(json.expires_in ?? 3599) - 60) * 1000 };
    return token.value;
  }

  async function post(path: string, body: unknown): Promise<{ status: number; json: Record<string, unknown> | null }> {
    for (let attempt = 0; ; attempt += 1) {
      const res = await fetchFn(`${host}${path}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${await accessToken(attempt > 0)}`, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (res.status === 401 && attempt === 0) continue; // an expired token: refresh once
      return { status: res.status, json: (await res.json().catch(() => null)) as Record<string, unknown> | null };
    }
  }

  return {
    name: 'daraja',
    async initiate(input) {
      const { status, json } = await post('/mpesa/stkpush/v1/processrequest', buildStkPushBody(cfg, input, darajaTimestamp(now())));
      const checkout = json?.CheckoutRequestID;
      if (status >= 200 && status < 300 && String(json?.ResponseCode) === '0' && typeof checkout === 'string') {
        return { merchantRequestId: String(json?.MerchantRequestID ?? ''), checkoutRequestId: checkout };
      }
      // 4xx and a non-zero ResponseCode are definitive refusals; a 5xx or an unreadable body may still have reached the phone.
      if (status >= 400 && status < 500 || (status < 300 && json?.ResponseCode !== undefined)) {
        throw new ProviderRejectedError(String(json?.errorMessage ?? json?.ResponseDescription ?? `Daraja refused (${status})`), String(json?.errorCode ?? json?.ResponseCode ?? ''));
      }
      throw new Error(`Daraja initiate unconfirmed (${status})`);
    },

    async query(checkoutRequestId): Promise<QueryResult> {
      const timestamp = darajaTimestamp(now());
      const { status, json } = await post('/mpesa/stkpushquery/v1/query', {
        BusinessShortCode: cfg.shortcode,
        Password: darajaPassword(cfg.shortcode, cfg.passkey, timestamp),
        Timestamp: timestamp,
        CheckoutRequestID: checkoutRequestId,
      });
      // A transaction still in flight answers with an error body (HTTP 500), never a result: not terminal.
      if (status < 200 || status >= 300 || json?.ResultCode === undefined || json?.ResultCode === null) {
        return { state: 'processing', resultCode: null, resultDesc: String(json?.errorMessage ?? '') || null };
      }
      const resultCode = Number(json.ResultCode);
      const resultDesc = typeof json.ResultDesc === 'string' ? json.ResultDesc : null;
      if (!Number.isFinite(resultCode) || resultCode === STILL_PROCESSING) return { state: 'processing', resultCode: null, resultDesc };
      return { state: resultCode === 0 ? 'success' : 'failed', resultCode, resultDesc };
    },

    parseCallback: parseStkCallback,
  };
}
