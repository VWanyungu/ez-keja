import { badRequest } from '../../lib/http-error.js';
import { decodeCursor, parseKeysetQuery, type KeysetCursor } from '../../lib/keyset.js';
import { asRecord, parseOptionalText, parseText, rejectUnknownFields } from '../../lib/validation.js';
import { REVIEW_REPORT_REASONS } from '../reports/schemas.js';

export const REVIEW_BODY_MIN = 10;
export const REVIEW_BODY_MAX = 2000;
export const MAX_REVIEW_WRITES_PER_DAY = 3;
export const MIN_ACCOUNT_AGE_HOURS = 24;
export const REVIEW_WINDOW_DAYS = 90;

export interface SaveReviewInput {
  rating: number;
  body: string | null;
}

export function parseSaveReviewBody(raw: unknown): SaveReviewInput {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['rating', 'body']);
  if (typeof obj.rating !== 'number' || !Number.isInteger(obj.rating) || obj.rating < 1 || obj.rating > 5) {
    throw badRequest('Field "rating" must be a whole number from 1 to 5.');
  }
  const body = parseOptionalText(obj.body, 'body', REVIEW_BODY_MAX) ?? null;
  if (body !== null && body.length < REVIEW_BODY_MIN) throw badRequest(`Field "body" must be at least ${REVIEW_BODY_MIN} characters, or left out.`);
  return { rating: obj.rating, body };
}

export interface ReviewReportInput {
  reason: (typeof REVIEW_REPORT_REASONS)[number];
  comment: string | null;
}

export function parseReviewReportBody(raw: unknown): ReviewReportInput {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['reason', 'comment']);
  if (typeof obj.reason !== 'string' || !(REVIEW_REPORT_REASONS as readonly string[]).includes(obj.reason)) {
    throw badRequest(`Field "reason" must be one of: ${REVIEW_REPORT_REASONS.join(', ')}.`);
  }
  return { reason: obj.reason as ReviewReportInput['reason'], comment: parseOptionalText(obj.comment, 'comment', 2000) ?? null };
}

/** Hide and restore both need a reason the author is told (N-51). */
export function parseModerationBody(raw: unknown): { reason: string } {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['reason']);
  if (typeof obj.reason !== 'string' || obj.reason.trim() === '') throw badRequest('Field "reason" is required.', { code: 'REASON_REQUIRED' });
  return { reason: parseText(obj.reason, 'reason', 1, 500) };
}

export const REVIEW_STATUSES = ['published', 'hidden', 'withdrawn'] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export interface AdminReviewsQuery {
  limit: number;
  cursor: (KeysetCursor & { open: number }) | null;
  status: ReviewStatus | null;
  reported: boolean;
}

/** Admin list order: reviews with open reports first, then newest. The cursor also carries the open-report flag. */
export function parseAdminReviewsQuery(query: Record<string, unknown>): AdminReviewsQuery {
  let status: ReviewStatus | null = null;
  if (query.status !== undefined) {
    if (typeof query.status !== 'string' || !(REVIEW_STATUSES as readonly string[]).includes(query.status)) {
      throw badRequest('Query "status" must be "published", "hidden" or "withdrawn".');
    }
    status = query.status as ReviewStatus;
  }
  if (query.reported !== undefined && query.reported !== 'true' && query.reported !== 'false') throw badRequest('Query "reported" must be "true" or "false".');
  const { limit } = parseKeysetQuery({ limit: query.limit });
  let cursor: AdminReviewsQuery['cursor'] = null;
  if (query.cursor !== undefined) {
    if (typeof query.cursor !== 'string') throw badRequest('Query "cursor" is not valid. Use the "nextCursor" of the previous page.');
    try {
      const parsed = JSON.parse(Buffer.from(query.cursor, 'base64url').toString('utf8')) as { o?: unknown; t?: unknown; id?: unknown };
      const base = decodeCursor(Buffer.from(JSON.stringify({ t: parsed.t, id: parsed.id })).toString('base64url'));
      if (parsed.o !== 0 && parsed.o !== 1) throw new Error('bad flag');
      cursor = { ...base, open: parsed.o };
    } catch {
      throw badRequest('Query "cursor" is not valid. Use the "nextCursor" of the previous page.');
    }
  }
  return { limit, cursor, status, reported: query.reported === 'true' };
}

export const encodeAdminCursor = (c: { open: number; t: string; id: string }): string => Buffer.from(JSON.stringify({ o: c.open, t: c.t, id: c.id })).toString('base64url');
