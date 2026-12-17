import { badRequest } from '../../lib/http-error.js';
import { parseKeysetQuery, type KeysetQuery } from '../../lib/keyset.js';
import {
  asRecord, parseOptionalText, parseOptionalUuid, parseRequiredUuid, parseText, parseWholeNumber, rejectUnknownFields,
} from '../../lib/validation.js';
import { nairobiDate } from '../visits/week.js';
import { parseFutureTime } from '../viewings/schemas.js';
import { SEARCH_STATUSES, type SearchStatus } from './state.js';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

function parseDate(value: unknown, field: string): string {
  if (typeof value !== 'string' || !DATE_ONLY.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`)) || new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value) {
    throw badRequest(`Field "${field}" must be a date written YYYY-MM-DD.`);
  }
  return value;
}

/** A Kenyan mobile number written 07.., 01.., 254.. or +254.. becomes +254XXXXXXXXX (what the payments ledger accepts). */
export function normaliseKenyanMsisdn(value: unknown, field = 'msisdn'): string {
  if (typeof value !== 'string') throw badRequest(`Field "${field}" is required.`);
  const digits = value.replace(/[\s-]/g, '');
  const local = /^(?:\+?254|0)([17][0-9]{8})$/.exec(digits)?.[1];
  if (!local) throw badRequest(`Field "${field}" must be a Kenyan mobile number such as 0712345678.`);
  return `+254${local}`;
}

export interface RequirementsInput {
  areaId: string;
  budgetKes: number;
  spaceCategoryId: string;
  moveInDate: string;
  notes: string | null;
}

const REQUIREMENT_FIELDS = ['areaId', 'budgetKes', 'spaceCategoryId', 'moveInDate', 'notes'] as const;

function parseMoveIn(value: unknown, now: Date): string {
  const date = parseDate(value, 'moveInDate');
  const today = nairobiDate(now);
  if (date < today) throw badRequest('Field "moveInDate" cannot be in the past.', { code: 'TIME_IN_PAST' });
  if (date > nairobiDate(new Date(now.getTime() + 400 * 86_400_000))) throw badRequest('Field "moveInDate" must be within 400 days.');
  return date;
}

export function parseCreateSearchBody(raw: unknown, now = new Date()): RequirementsInput {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, REQUIREMENT_FIELDS);
  return {
    areaId: parseRequiredUuid(obj.areaId, 'areaId'),
    budgetKes: parseWholeNumber(obj.budgetKes, 'budgetKes', 1000, 100_000_000),
    spaceCategoryId: parseRequiredUuid(obj.spaceCategoryId, 'spaceCategoryId'),
    moveInDate: parseMoveIn(obj.moveInDate, now),
    notes: parseOptionalText(obj.notes, 'notes', 1000) ?? null,
  };
}

export function parseUpdateSearchBody(raw: unknown, now = new Date()): Partial<RequirementsInput> {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, REQUIREMENT_FIELDS);
  const patch: Partial<RequirementsInput> = {};
  if (obj.areaId !== undefined) patch.areaId = parseRequiredUuid(obj.areaId, 'areaId');
  if (obj.budgetKes !== undefined) patch.budgetKes = parseWholeNumber(obj.budgetKes, 'budgetKes', 1000, 100_000_000);
  if (obj.spaceCategoryId !== undefined) patch.spaceCategoryId = parseRequiredUuid(obj.spaceCategoryId, 'spaceCategoryId');
  if (obj.moveInDate !== undefined) patch.moveInDate = parseMoveIn(obj.moveInDate, now);
  if (obj.notes !== undefined) patch.notes = parseOptionalText(obj.notes, 'notes', 1000) ?? null;
  if (Object.keys(patch).length === 0) throw badRequest(`Provide at least one of: ${REQUIREMENT_FIELDS.join(', ')}.`);
  return patch;
}

export function parseAcceptBody(raw: unknown): { termsId: string; msisdn: string } {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['termsId', 'acceptRefundTerms', 'msisdn']);
  const termsId = parseRequiredUuid(obj.termsId, 'termsId');
  if (obj.acceptRefundTerms !== true) {
    throw badRequest('Accept the terms and the refund terms first (acceptRefundTerms: true).', { code: 'TERMS_NOT_ACCEPTED' });
  }
  return { termsId, msisdn: normaliseKenyanMsisdn(obj.msisdn) };
}

export const parseReasonBody = (raw: unknown, field = 'reason'): string => {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, [field]);
  return parseText(obj[field], field, 3, 500);
};

export interface ListSearchesQuery extends KeysetQuery {
  status: SearchStatus | null;
  unassigned: boolean;
  overdue: boolean;
  disputed: boolean;
}

const flag = (v: unknown, name: string): boolean => {
  if (v === undefined) return false;
  if (v === '1' || v === 'true') return true;
  if (v === '0' || v === 'false') return false;
  throw badRequest(`Query "${name}" must be 1 or 0.`);
};

export function parseListSearchesQuery(query: Record<string, unknown>): ListSearchesQuery {
  let status: SearchStatus | null = null;
  if (query.status !== undefined) {
    if (typeof query.status !== 'string' || !(SEARCH_STATUSES as readonly string[]).includes(query.status)) {
      throw badRequest(`Query "status" must be one of: ${SEARCH_STATUSES.join(', ')}.`);
    }
    status = query.status as SearchStatus;
  }
  return { ...parseKeysetQuery(query), status, unassigned: flag(query.unassigned, 'unassigned'), overdue: flag(query.overdue, 'overdue'), disputed: flag(query.disputed, 'disputed') };
}

// ---- agent -----------------------------------------------------------------------------------------------

export type CandidateInput =
  | { kind: 'listed'; spaceTypeId: string }
  | { kind: 'unlisted'; title: string; addressText: string; rentKes: number; description: string | null; landlordName: string | null; landlordPhone: string | null };

export function parseCandidateBody(raw: unknown): CandidateInput {
  const obj = asRecord(raw);
  if (obj.kind === 'listed') {
    rejectUnknownFields(obj, ['kind', 'spaceTypeId']);
    return { kind: 'listed', spaceTypeId: parseRequiredUuid(obj.spaceTypeId, 'spaceTypeId') };
  }
  if (obj.kind !== 'unlisted') throw badRequest('Field "kind" must be "listed" or "unlisted".');
  rejectUnknownFields(obj, ['kind', 'title', 'addressText', 'rentKes', 'description', 'landlordName', 'landlordPhone']);
  return {
    kind: 'unlisted',
    title: parseText(obj.title, 'title', 2, 120),
    addressText: parseText(obj.addressText, 'addressText', 3, 300),
    rentKes: parseWholeNumber(obj.rentKes, 'rentKes', 1, 100_000_000),
    description: parseOptionalText(obj.description, 'description', 1000) ?? null,
    landlordName: parseOptionalText(obj.landlordName, 'landlordName', 120) ?? null,
    landlordPhone: parseOptionalText(obj.landlordPhone, 'landlordPhone', 30) ?? null,
  };
}

export function parseCheckedBody(raw: unknown): { note: string | null } {
  const obj = asRecord(raw ?? {});
  rejectUnknownFields(obj, ['note']);
  return { note: parseOptionalText(obj.note, 'note', 500) ?? null };
}

export function parsePermissionBody(raw: unknown): { status: 'not_asked' | 'granted' | 'refused'; fileId: string | null } {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['status', 'fileId']);
  if (obj.status !== 'not_asked' && obj.status !== 'granted' && obj.status !== 'refused') {
    throw badRequest('Field "status" must be not_asked, granted or refused.');
  }
  const fileId = parseOptionalUuid(obj.fileId, 'fileId') ?? null;
  if (obj.status === 'granted' && !fileId) throw badRequest('A granted permission needs the uploaded proof ("fileId").', { code: 'PERMISSION_FILE_REQUIRED' });
  return { status: obj.status, fileId };
}

export function parsePromoteBody(raw: unknown): { buildingId: string } {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['buildingId']);
  return { buildingId: parseRequiredUuid(obj.buildingId, 'buildingId') };
}

export function parseViewingBody(raw: unknown, now?: () => number): { candidateId: string; scheduledFor: string } {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['candidateId', 'scheduledFor']);
  const scheduledFor = (() => {
    try {
      return parseFutureTime(obj.scheduledFor, 'scheduledFor', now);
    } catch (err) {
      if ((err as { code?: string }).code === 'VIEWING_TIME_IN_PAST') throw badRequest('Field "scheduledFor" must be in the future.', { code: 'TIME_IN_PAST' });
      throw err;
    }
  })();
  return { candidateId: parseRequiredUuid(obj.candidateId, 'candidateId'), scheduledFor };
}

export const VIEWING_AGENT_STATUSES = ['done', 'no_show', 'cancelled_by_agent'] as const;

export function parseViewingPatchBody(raw: unknown, now?: () => number): { status?: (typeof VIEWING_AGENT_STATUSES)[number]; scheduledFor?: string } {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['status', 'scheduledFor']);
  const patch: { status?: (typeof VIEWING_AGENT_STATUSES)[number]; scheduledFor?: string } = {};
  if (obj.status !== undefined) {
    if (!(VIEWING_AGENT_STATUSES as readonly unknown[]).includes(obj.status)) throw badRequest(`Field "status" must be one of: ${VIEWING_AGENT_STATUSES.join(', ')}.`);
    patch.status = obj.status as (typeof VIEWING_AGENT_STATUSES)[number];
  }
  if (obj.scheduledFor !== undefined) patch.scheduledFor = parseViewingBody({ candidateId: '00000000-0000-4000-8000-000000000000', scheduledFor: obj.scheduledFor }, now).scheduledFor;
  if (Object.keys(patch).length === 0 || (patch.status && patch.scheduledFor)) throw badRequest('Send either "status" or "scheduledFor".');
  return patch;
}

export function parseTimeBody(raw: unknown, now = new Date()): { minutes: number; workedOn: string; note: string | null } {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['minutes', 'workedOn', 'note']);
  const workedOn = parseDate(obj.workedOn, 'workedOn');
  if (workedOn > nairobiDate(now)) throw badRequest('Field "workedOn" cannot be in the future.');
  if (workedOn < nairobiDate(new Date(now.getTime() - 60 * 86_400_000))) throw badRequest('Field "workedOn" cannot be more than 60 days ago.');
  return { minutes: parseWholeNumber(obj.minutes, 'minutes', 1, 600), workedOn, note: parseOptionalText(obj.note, 'note', 500) ?? null };
}

export function parseOutcomeBody(raw: unknown): { outcome: 'found' | 'nothing_found'; summary: string | null } {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['outcome', 'summary']);
  if (obj.outcome !== 'found' && obj.outcome !== 'nothing_found') throw badRequest('Field "outcome" must be "found" or "nothing_found".');
  if (obj.outcome === 'nothing_found') return { outcome: 'nothing_found', summary: parseText(obj.summary, 'summary', 20, 2000) };
  return { outcome: 'found', summary: parseOptionalText(obj.summary, 'summary', 2000) ?? null };
}

// ---- admin -----------------------------------------------------------------------------------------------

export function parseAssignBody(raw: unknown): { agentId: string; overrideReason: string | null } {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['agentId', 'overrideReason']);
  return { agentId: parseRequiredUuid(obj.agentId, 'agentId'), overrideReason: obj.overrideReason === undefined ? null : parseText(obj.overrideReason, 'overrideReason', 3, 500) };
}

export function parseRefundBody(raw: unknown): { amountKes: number; reason: string } {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['amountKes', 'reason']);
  return { amountKes: parseWholeNumber(obj.amountKes, 'amountKes', 1, 150_000), reason: parseText(obj.reason, 'reason', 3, 500) };
}

export function parseRejectOutcomeBody(raw: unknown): { reason: string | null } {
  const obj = asRecord(raw ?? {});
  rejectUnknownFields(obj, ['reason']);
  return { reason: parseOptionalText(obj.reason, 'reason', 500) ?? null };
}

export function parseAdminCancelBody(raw: unknown): { reason: string; refundKes: number | null; payAgent: boolean } {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['reason', 'refundKes', 'payAgent']);
  if (obj.payAgent !== undefined && typeof obj.payAgent !== 'boolean') throw badRequest('Field "payAgent" must be true or false.');
  return {
    reason: parseText(obj.reason, 'reason', 3, 500),
    refundKes: obj.refundKes === undefined ? null : parseWholeNumber(obj.refundKes, 'refundKes', 0, 150_000),
    payAgent: obj.payAgent === true,
  };
}

export function parseCapacityBody(raw: unknown): { isActive: boolean; maxOpen?: number; weeklyMinutesCap?: number } {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['isActive', 'maxOpen', 'weeklyMinutesCap']);
  if (typeof obj.isActive !== 'boolean') throw badRequest('Field "isActive" must be true or false.');
  // Left out on a first enable = the defaults in `settings`.
  return {
    isActive: obj.isActive,
    ...(obj.maxOpen === undefined ? {} : { maxOpen: parseWholeNumber(obj.maxOpen, 'maxOpen', 1, 50) }),
    ...(obj.weeklyMinutesCap === undefined ? {} : { weeklyMinutesCap: parseWholeNumber(obj.weeklyMinutesCap, 'weeklyMinutesCap', 60, 6000) }),
  };
}

export interface TermsInput {
  version: string;
  priceKes: number;
  refundKes: number;
  maxViewings: number;
  windowDays: number;
  bodyEn: string;
  bodySw: string;
  effectiveAt: string | null;
}

export function parseTermsBody(raw: unknown): TermsInput {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['version', 'priceKes', 'refundKes', 'maxViewings', 'windowDays', 'bodyEn', 'bodySw', 'effectiveAt']);
  const priceKes = parseWholeNumber(obj.priceKes, 'priceKes', 1, 150_000);
  const refundKes = parseWholeNumber(obj.refundKes, 'refundKes', 1, 150_000);
  if (refundKes >= priceKes) throw badRequest('Field "refundKes" must be less than "priceKes": the platform keeps the difference.');
  let effectiveAt: string | null = null;
  if (obj.effectiveAt !== undefined && obj.effectiveAt !== null) {
    const ms = typeof obj.effectiveAt === 'string' ? Date.parse(obj.effectiveAt) : Number.NaN;
    if (!Number.isFinite(ms)) throw badRequest('Field "effectiveAt" must be an ISO-8601 date and time.');
    effectiveAt = new Date(ms).toISOString();
  }
  return {
    version: parseText(obj.version, 'version', 1, 40),
    priceKes,
    refundKes,
    maxViewings: parseWholeNumber(obj.maxViewings, 'maxViewings', 1, 20),
    windowDays: parseWholeNumber(obj.windowDays, 'windowDays', 1, 60),
    bodyEn: parseText(obj.bodyEn, 'bodyEn', 20, 4000),
    bodySw: parseText(obj.bodySw, 'bodySw', 20, 4000),
    effectiveAt,
  };
}
