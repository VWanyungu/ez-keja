/**
 * The provider seam (design 01 section 4): Daraja in staging and production, a fake in tests and development.
 * Nothing outside modules/payments depends on this file; callers use the PaymentsPort in port.ts.
 */
export interface InitiateInput {
  chargeId: string;
  amountKes: number;
  /** `+2547xxxxxxxx` */
  msisdn: string;
  /** Shown to the payer, at most 12 characters. */
  accountRef: string;
  /** At most 13 characters. */
  description: string;
}

export interface QueryResult {
  state: 'success' | 'failed' | 'processing';
  resultCode: number | null;
  resultDesc: string | null;
}

export interface ParsedCallback {
  checkoutRequestId: string;
  merchantRequestId: string | null;
  resultCode: number;
  resultDesc: string;
  receipt: string | null;
  amount: number | null;
  msisdn: string | null;
  paidAt: Date | null;
}

export interface PaymentProvider {
  name: 'daraja' | 'fake';
  initiate(input: InitiateInput): Promise<{ merchantRequestId: string; checkoutRequestId: string }>;
  query(checkoutRequestId: string): Promise<QueryResult>;
  parseCallback(body: unknown): ParsedCallback | null;
}

/** The provider answered and said no (a definitive refusal). Anything else thrown from `initiate` is "unconfirmed". */
export class ProviderRejectedError extends Error {
  constructor(message: string, readonly code: string | null = null) {
    super(message);
    this.name = 'ProviderRejectedError';
  }
}

/** 1032 cancelled, 1 insufficient funds, 2001 wrong PIN, 1037 timeout, else other (design 01 section 4). */
export function failureCodeFor(resultCode: number | null): string {
  switch (resultCode) {
    case 1032: return 'cancelled';
    case 1: return 'insufficient_funds';
    case 2001: return 'wrong_pin';
    case 1037: return 'timeout';
    default: return 'other';
  }
}

const asObject = (v: unknown): Record<string, unknown> | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/** `20261219102115` (Nairobi time, UTC+3, no daylight saving) to a Date. */
function parseTransactionDate(v: unknown): Date | null {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(String(v ?? ''));
  if (!m) return null;
  const d = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}+03:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** The Daraja STK callback shape: `{ Body: { stkCallback: { ..., CallbackMetadata: { Item: [{ Name, Value }] } } } }`. Null when malformed. */
export function parseStkCallback(body: unknown): ParsedCallback | null {
  const cb = asObject(asObject(asObject(body)?.Body)?.stkCallback);
  if (!cb) return null;
  const checkoutRequestId = typeof cb.CheckoutRequestID === 'string' ? cb.CheckoutRequestID : '';
  const resultCode = Number(cb.ResultCode);
  if (checkoutRequestId === '' || cb.ResultCode === undefined || cb.ResultCode === null || cb.ResultCode === '' || !Number.isFinite(resultCode)) return null;
  const items = Array.isArray(asObject(cb.CallbackMetadata)?.Item) ? ((cb.CallbackMetadata as { Item: unknown[] }).Item) : [];
  const meta = new Map<string, unknown>();
  for (const item of items) {
    const o = asObject(item);
    if (o && typeof o.Name === 'string') meta.set(o.Name, o.Value);
  }
  const amount = meta.has('Amount') ? Number(meta.get('Amount')) : null;
  const receipt = meta.get('MpesaReceiptNumber');
  const phone = meta.get('PhoneNumber');
  return {
    checkoutRequestId,
    merchantRequestId: typeof cb.MerchantRequestID === 'string' ? cb.MerchantRequestID : null,
    resultCode,
    resultDesc: typeof cb.ResultDesc === 'string' ? cb.ResultDesc : '',
    receipt: typeof receipt === 'string' && receipt !== '' ? receipt : null,
    amount: amount !== null && Number.isFinite(amount) ? amount : null,
    msisdn: phone == null ? null : `+${String(phone)}`,
    paidAt: parseTransactionDate(meta.get('TransactionDate')),
  };
}
