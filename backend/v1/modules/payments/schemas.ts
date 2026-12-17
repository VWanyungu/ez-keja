import { badRequest } from '../../lib/http-error.js';
import { parseKeysetQuery, type KeysetQuery } from '../../lib/keyset.js';
import { asRecord, parseText, parseWholeNumber, rejectUnknownFields } from '../../lib/validation.js';
import { isUuid } from '../../lib/uuid.js';

const STATUSES = ['pending', 'succeeded', 'failed', 'expired'] as const;
const PURPOSES = ['pass', 'assisted_search'] as const;

function oneOf<T extends string>(v: unknown, allowed: readonly T[], name: string): T | null {
  if (v === undefined) return null;
  if (typeof v !== 'string' || !(allowed as readonly string[]).includes(v)) throw badRequest(`Query "${name}" must be one of ${allowed.join(', ')}.`);
  return v as T;
}

function date(v: unknown, name: string): string | null {
  if (v === undefined) return null;
  if (typeof v !== 'string' || Number.isNaN(Date.parse(v))) throw badRequest(`Query "${name}" must be a date, such as 2026-12-01.`);
  return new Date(v).toISOString();
}

export interface AdminChargesQuery extends KeysetQuery {
  status: (typeof STATUSES)[number] | null;
  purpose: (typeof PURPOSES)[number] | null;
  userId: string | null;
  from: string | null;
  to: string | null;
}

export function parseAdminChargesQuery(query: Record<string, unknown>): AdminChargesQuery {
  for (const k of Object.keys(query)) if (!['status', 'purpose', 'userId', 'from', 'to', 'limit', 'cursor'].includes(k)) throw badRequest(`Query "${k}" is not a filter.`);
  if (query.userId !== undefined && (typeof query.userId !== 'string' || !isUuid(query.userId))) throw badRequest('Query "userId" must be a valid UUID.');
  return {
    ...parseKeysetQuery(query),
    status: oneOf(query.status, STATUSES, 'status'),
    purpose: oneOf(query.purpose, PURPOSES, 'purpose'),
    userId: (query.userId as string | undefined) ?? null,
    from: date(query.from, 'from'),
    to: date(query.to, 'to'),
  };
}

export interface SummaryQuery {
  from: string | null;
  to: string | null;
}

export function parseSummaryQuery(query: Record<string, unknown>): SummaryQuery {
  for (const k of Object.keys(query)) if (!['from', 'to'].includes(k)) throw badRequest(`Query "${k}" is not a filter.`);
  return { from: date(query.from, 'from'), to: date(query.to, 'to') };
}

export function parseRefundBody(raw: unknown): { amountKes: number; reason: string } {
  const body = asRecord(raw);
  rejectUnknownFields(body, ['amountKes', 'reason']);
  return { amountKes: parseWholeNumber(body.amountKes, 'amountKes', 1, 150_000), reason: parseText(body.reason, 'reason', 3, 500) };
}

export function parsePayoutBody(raw: unknown): { payoutReference: string } {
  const body = asRecord(raw);
  rejectUnknownFields(body, ['payoutReference']);
  return { payoutReference: parseText(body.payoutReference, 'payoutReference', 3, 60) };
}

/** The statement arrives as `text/csv` or as `{ "csv": "..." }`. */
export function parseStatementBody(raw: unknown): string {
  const text = typeof raw === 'string' ? raw : typeof raw === 'object' && raw !== null && typeof (raw as { csv?: unknown }).csv === 'string' ? (raw as { csv: string }).csv : '';
  if (text.trim() === '') throw badRequest('Send the M-Pesa statement as CSV text.', { code: 'CSV_REQUIRED' });
  if (text.length > 2_000_000) throw badRequest('The statement is too large (2 MB at most).', { code: 'CSV_TOO_LARGE' });
  return text;
}
