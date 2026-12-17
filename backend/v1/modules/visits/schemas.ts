import { badRequest } from '../../lib/http-error.js';
import { parseKeysetQuery, type KeysetQuery } from '../../lib/keyset.js';
import { asRecord, parseOptionalText, parseOptionalUuid, parseRequiredUuid, parseText, rejectUnknownFields } from '../../lib/validation.js';
import { parseVacantCount } from '../availability/schemas.js';

export interface VisitInput {
  photoFileId: string;
  counts: Array<{ spaceTypeId: string; vacantCount: number }>;
  note: string | null;
}

/**
 * Only the photo, the counts and a note. There is deliberately no field for a time or a place: the visit time is the
 * server's, and no location is accepted, read or stored (owner decision 2026-12-17). Unknown fields are refused, so a
 * client that sends `lat`, `lng` or `visitedAt` gets a 400 instead of having them silently dropped.
 */
export function parseVisitBody(raw: unknown): VisitInput {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['photoFileId', 'counts', 'note']);
  if (!Array.isArray(obj.counts) || obj.counts.length === 0 || obj.counts.length > 200) {
    throw badRequest('Field "counts" must list every space type of the building.', { code: 'VISIT_COUNTS_INCOMPLETE' });
  }
  const counts = obj.counts.map((item, i) => {
    const row = asRecord(item);
    rejectUnknownFields(row, ['spaceTypeId', 'vacantCount']);
    return { spaceTypeId: parseRequiredUuid(row.spaceTypeId, `counts[${i}].spaceTypeId`), vacantCount: parseVacantCount(row.vacantCount) };
  });
  return { photoFileId: parseRequiredUuid(obj.photoFileId, 'photoFileId'), counts, note: parseOptionalText(obj.note, 'note', 500) ?? null };
}

export const parseReasonBody = (raw: unknown): string => {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['reason']);
  return parseText(obj.reason, 'reason', 3, 500);
};

export function parseSpotCheckBody(raw: unknown): { result: 'ok' | 'failed'; note: string | null } {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['result', 'note']);
  if (obj.result !== 'ok' && obj.result !== 'failed') throw badRequest('Field "result" must be "ok" or "failed".');
  return { result: obj.result, note: parseOptionalText(obj.note, 'note', 500) ?? null };
}

export function parseVisitAgentBody(raw: unknown): { agentId: string | null } {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['agentId']);
  if (obj.agentId === undefined) throw badRequest('Field "agentId" is required (null removes the assignment).');
  return { agentId: parseOptionalUuid(obj.agentId, 'agentId') ?? null };
}

export interface ListVisitsQuery extends KeysetQuery {
  status: 'recorded' | 'rejected' | null;
  buildingId: string | null;
}

export function parseListVisitsQuery(query: Record<string, unknown>): ListVisitsQuery {
  if (query.status !== undefined && query.status !== 'recorded' && query.status !== 'rejected') throw badRequest('Query "status" must be recorded or rejected.');
  return {
    ...parseKeysetQuery(query),
    status: (query.status as 'recorded' | 'rejected' | undefined) ?? null,
    buildingId: query.buildingId === undefined ? null : parseRequiredUuid(query.buildingId, 'buildingId'),
  };
}
