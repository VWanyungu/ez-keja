import { asRecord, parseOptionalText, parseRequiredUuid, parseText, parseWholeNumber, rejectUnknownFields } from '../../lib/validation.js';
import { badRequest } from '../../lib/http-error.js';
import { normaliseMsisdn } from '../payments/msisdn.js';
import { parseKeysetQuery, type KeysetQuery } from '../../lib/keyset.js';

export function parsePurchaseBody(raw: unknown): { msisdn: string } {
  const body = asRecord(raw);
  rejectUnknownFields(body, ['msisdn']);
  return { msisdn: normaliseMsisdn(body.msisdn) };
}

export interface GrantPassInput {
  userId: string;
  days: number;
  reason: string;
}

export function parseGrantBody(raw: unknown): GrantPassInput {
  const body = asRecord(raw);
  rejectUnknownFields(body, ['userId', 'days', 'reason']);
  return {
    userId: parseRequiredUuid(body.userId, 'userId'),
    days: parseWholeNumber(body.days, 'days', 1, 365),
    reason: parseText(body.reason, 'reason', 3, 500),
  };
}

export function parseRevokeBody(raw: unknown): { reason: string } {
  const body = asRecord(raw);
  rejectUnknownFields(body, ['reason']);
  return { reason: parseText(body.reason, 'reason', 3, 500) };
}

export interface ListPassesQuery extends KeysetQuery {
  userId: string | null;
  state: 'active' | 'expired' | 'revoked' | null;
}

export function parseListPassesQuery(query: Record<string, unknown>): ListPassesQuery {
  for (const k of Object.keys(query)) if (!['userId', 'state', 'limit', 'cursor'].includes(k)) throw badRequest(`Query "${k}" is not a filter.`);
  const state = query.state;
  if (state !== undefined && state !== 'active' && state !== 'expired' && state !== 'revoked') throw badRequest('Query "state" must be "active", "expired" or "revoked".');
  const userId = parseOptionalText(query.userId, 'userId', 36);
  if (userId) parseRequiredUuid(userId, 'userId');
  return { ...parseKeysetQuery(query), userId: userId ?? null, state: (state as ListPassesQuery['state']) ?? null };
}
