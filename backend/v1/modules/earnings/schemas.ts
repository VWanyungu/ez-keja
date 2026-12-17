import { badRequest } from '../../lib/http-error.js';
import { parseKeysetQuery, type KeysetQuery } from '../../lib/keyset.js';
import { parseDateRange, type DateRange } from '../../lib/date-range.js';
import { asRecord, parseOptionalText, parseRequiredUuid, parseText, parseWholeNumber, rejectUnknownFields } from '../../lib/validation.js';

export interface EarningsQuery extends KeysetQuery, DateRange {}

export const parseEarningsQuery = (query: Record<string, unknown>): EarningsQuery => ({ ...parseKeysetQuery(query, 25, 100), ...parseDateRange(query) });

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const optionalDate = (v: unknown, field: string): string | null => {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string' || !DATE_ONLY.test(v) || Number.isNaN(Date.parse(`${v}T00:00:00Z`))) throw badRequest(`Field "${field}" must be a date written YYYY-MM-DD.`);
  return v;
};

export interface PayoutInput {
  userId: string;
  amountKes: number;
  mpesaReceipt: string;
  paidAt: string;
  periodFrom: string | null;
  periodTo: string | null;
  note: string | null;
}

export function parsePayoutBody(raw: unknown, now = Date.now()): PayoutInput {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['userId', 'amountKes', 'mpesaReceipt', 'paidAt', 'periodFrom', 'periodTo', 'note']);
  const paidMs = typeof obj.paidAt === 'string' ? Date.parse(obj.paidAt) : Number.NaN;
  if (!Number.isFinite(paidMs)) throw badRequest('Field "paidAt" must be the ISO-8601 time of the M-Pesa payment.');
  if (paidMs > now + 5 * 60_000) throw badRequest('Field "paidAt" cannot be in the future.');
  const receipt = parseText(obj.mpesaReceipt, 'mpesaReceipt', 6, 30).toUpperCase();
  if (!/^[A-Z0-9]+$/.test(receipt)) throw badRequest('Field "mpesaReceipt" must be letters and digits only.');
  const periodFrom = optionalDate(obj.periodFrom, 'periodFrom');
  const periodTo = optionalDate(obj.periodTo, 'periodTo');
  if (periodFrom && periodTo && periodFrom > periodTo) throw badRequest('Field "periodFrom" must not be after "periodTo".');
  return {
    userId: parseRequiredUuid(obj.userId, 'userId'),
    amountKes: parseWholeNumber(obj.amountKes, 'amountKes', 1, 1_000_000),
    mpesaReceipt: receipt,
    paidAt: new Date(paidMs).toISOString(),
    periodFrom, periodTo,
    note: parseOptionalText(obj.note, 'note', 500) ?? null,
  };
}

export const parseReasonBody = (raw: unknown): string => {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['reason']);
  return parseText(obj.reason, 'reason', 3, 500);
};

export function parseAdjustmentBody(raw: unknown): { userId: string; amountKes: number; note: string } {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['userId', 'amountKes', 'note']);
  const amountKes = parseWholeNumber(obj.amountKes, 'amountKes', -1_000_000, 1_000_000);
  if (amountKes === 0) throw badRequest('Field "amountKes" cannot be zero.');
  return { userId: parseRequiredUuid(obj.userId, 'userId'), amountKes, note: parseText(obj.note, 'note', 3, 500) };
}
