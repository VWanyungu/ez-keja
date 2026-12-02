import { asRecord, parseOptionalUuid, rejectUnknownFields } from '../../lib/validation.js';

export interface ContactEventInput {
  spaceTypeId: string | null;
}

export interface PublicServicesQuery {
  areaId: string | null;
  categoryId: string | null;
}

/** FR-ENQ-004: the body is optional; only the space type the tap came from may be sent. */
export function parseContactEventBody(raw: unknown): ContactEventInput {
  if (raw === undefined || raw === null) return { spaceTypeId: null };
  const body = asRecord(raw);
  rejectUnknownFields(body, ['spaceTypeId']);
  return { spaceTypeId: parseOptionalUuid(body.spaceTypeId, 'spaceTypeId') ?? null };
}

export function parsePublicServicesQuery(raw: unknown): PublicServicesQuery {
  if (raw === undefined || raw === null) return { areaId: null, categoryId: null };
  const query = asRecord(raw);
  rejectUnknownFields(query, ['areaId', 'categoryId']);
  return {
    areaId: parseOptionalUuid(query.areaId, 'areaId') ?? null,
    categoryId: parseOptionalUuid(query.categoryId, 'categoryId') ?? null,
  };
}
