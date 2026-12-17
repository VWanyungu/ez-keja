import { badRequest } from '../../lib/http-error.js';

/** `07xx`, `01xx`, `+254..` and `254..` become `+2547xxxxxxxx` / `+2541xxxxxxxx`; anything else is 400 `INVALID_MSISDN`. */
export function normaliseMsisdn(raw: unknown): string {
  const digits = typeof raw === 'string' ? raw.replace(/[\s-]/g, '') : '';
  const m = /^(?:\+?254|0)([17][0-9]{8})$/.exec(digits);
  if (!m) throw badRequest('Enter a valid Safaricom M-Pesa number, such as 0712345678.', { code: 'INVALID_MSISDN' });
  return `+254${m[1]}`;
}

/** `+254712345678` to `+254*****678`: what event payloads and logs may hold. */
export const maskMsisdn = (msisdn: string): string => (msisdn.length > 6 ? `${msisdn.slice(0, 4)}${'*'.repeat(msisdn.length - 7)}${msisdn.slice(-3)}` : '***');

const PHONE_KEYS = /^(phone|phonenumber|msisdn|partya)$/i;

/** Deep copy with every phone-like value masked (events are append-only, so masking happens at write time). */
export function maskPayload(value: unknown): unknown {
  if (Array.isArray(value)) {
    // Daraja metadata items look like { Name: 'PhoneNumber', Value: 254712345678 }.
    const isPhoneItem = (v: unknown): boolean => typeof v === 'object' && v !== null && PHONE_KEYS.test(String((v as { Name?: unknown }).Name ?? ''));
    return value.map((v) =>
      isPhoneItem(v) ? { ...(v as object), Value: maskMsisdn(`+${String((v as { Value?: unknown }).Value ?? '')}`) } : maskPayload(v),
    );
  }
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, PHONE_KEYS.test(k) && v != null ? maskMsisdn(String(v).startsWith('+') ? String(v) : `+${String(v)}`) : maskPayload(v)]),
    );
  }
  return value;
}
