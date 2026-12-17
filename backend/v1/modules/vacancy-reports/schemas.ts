import { badRequest } from '../../lib/http-error.js';
import { parseKeysetQuery, type KeysetQuery } from '../../lib/keyset.js';
import { asRecord, parseOptionalText, parseOptionalUuid, parseRequiredUuid, rejectUnknownFields } from '../../lib/validation.js';
import { parseVacantCount } from '../availability/schemas.js';

export function parseReportBody(raw: unknown): { spaceTypeId: string; vacantCount: number; note: string | null } {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['spaceTypeId', 'vacantCount', 'note']);
  return { spaceTypeId: parseRequiredUuid(obj.spaceTypeId, 'spaceTypeId'), vacantCount: parseVacantCount(obj.vacantCount), note: parseOptionalText(obj.note, 'note', 500) ?? null };
}

export function parseDecideBody(raw: unknown): { genuine: boolean; note: string | null } {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['genuine', 'note']);
  if (typeof obj.genuine !== 'boolean') throw badRequest('Field "genuine" must be true or false.');
  return { genuine: obj.genuine, note: parseOptionalText(obj.note, 'note', 500) ?? null };
}

export function parseConsentBody(raw: unknown, now = Date.now()): { agreedAt: string; evidenceFileId: string | null } {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['agreedAt', 'evidenceFileId']);
  const ms = typeof obj.agreedAt === 'string' ? Date.parse(obj.agreedAt) : Number.NaN;
  if (!Number.isFinite(ms)) throw badRequest('Field "agreedAt" must be the date (and time) the landlord agreed, ISO-8601.');
  if (ms > now + 5 * 60_000) throw badRequest('Field "agreedAt" cannot be in the future.');
  return { agreedAt: new Date(ms).toISOString(), evidenceFileId: parseOptionalUuid(obj.evidenceFileId, 'evidenceFileId') ?? null };
}

export interface ListReportsQuery extends KeysetQuery {
  status: 'submitted' | 'confirmed' | 'rejected' | null;
}

export function parseListReportsQuery(query: Record<string, unknown>): ListReportsQuery {
  if (query.status !== undefined && !['submitted', 'confirmed', 'rejected'].includes(query.status as string)) {
    throw badRequest('Query "status" must be submitted, confirmed or rejected.');
  }
  return { ...parseKeysetQuery(query), status: (query.status as ListReportsQuery['status'] | undefined) ?? null };
}
