import { badRequest } from '../../lib/http-error.js';
import { asRecord, parseOptionalText, parseText, parseWholeNumber, rejectUnknownFields } from '../../lib/validation.js';
import { isUuid } from '../../lib/uuid.js';

const ISO_WITH_ZONE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$/;

export const MAX_SESSION_HOURS = 8;
export const BOOKING_CUTOFF_MIN = 60;
export const BOOKING_MAX_DAYS_AHEAD = 30;

export function parseIso(value: unknown, field: string): string {
  if (typeof value !== 'string' || !ISO_WITH_ZONE.test(value) || !Number.isFinite(Date.parse(value))) {
    throw badRequest(`Field "${field}" must be an ISO-8601 date and time with a time zone.`);
  }
  return new Date(value).toISOString();
}

export interface CreateSessionInput {
  startsAt: string;
  endsAt: string;
  slotMinutes: number;
  capacityPerSlot: number;
}

export function parseCreateSessionBody(raw: unknown, now: () => number = Date.now): CreateSessionInput {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['startsAt', 'endsAt', 'slotMinutes', 'capacityPerSlot']);
  const startsAt = parseIso(obj.startsAt, 'startsAt');
  const endsAt = parseIso(obj.endsAt, 'endsAt');
  const start = Date.parse(startsAt);
  const end = Date.parse(endsAt);
  if (start <= now()) throw badRequest('Field "startsAt" must be in the future.', { code: 'VIEWING_TIME_IN_PAST' });
  if (end <= start) throw badRequest('Field "endsAt" must be after "startsAt".');
  if (end - start > MAX_SESSION_HOURS * 3_600_000) throw badRequest(`A session lasts at most ${MAX_SESSION_HOURS} hours.`);
  const slotMinutes = obj.slotMinutes === undefined ? 15 : parseWholeNumber(obj.slotMinutes, 'slotMinutes', 5, 120);
  const capacityPerSlot = obj.capacityPerSlot === undefined ? 2 : parseWholeNumber(obj.capacityPerSlot, 'capacityPerSlot', 1, 10);
  if ((end - start) / 60_000 < slotMinutes) throw badRequest('The session must be at least one slot long.');
  return { startsAt, endsAt, slotMinutes, capacityPerSlot };
}

export function parsePatchSessionBody(raw: unknown): { endsAt?: string; capacityPerSlot?: number } {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['endsAt', 'capacityPerSlot']);
  if (obj.endsAt === undefined && obj.capacityPerSlot === undefined) throw badRequest('Send "endsAt" or "capacityPerSlot".');
  return {
    ...(obj.endsAt !== undefined ? { endsAt: parseIso(obj.endsAt, 'endsAt') } : {}),
    ...(obj.capacityPerSlot !== undefined ? { capacityPerSlot: parseWholeNumber(obj.capacityPerSlot, 'capacityPerSlot', 1, 10) } : {}),
  };
}

export function parseCancelBody(raw: unknown): { reason: string | null } {
  if (raw === undefined || raw === null) return { reason: null };
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['reason']);
  return { reason: parseOptionalText(obj.reason, 'reason', 300) ?? null };
}

export function parseSettingsBody(raw: unknown): { priorityForBookings: boolean } {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['priorityForBookings']);
  if (typeof obj.priorityForBookings !== 'boolean') throw badRequest('Field "priorityForBookings" must be true or false.');
  return { priorityForBookings: obj.priorityForBookings };
}

export function parseBookingBody(raw: unknown): { spaceTypeId: string; slotStart: string } {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['spaceTypeId', 'slotStart']);
  if (typeof obj.spaceTypeId !== 'string' || !isUuid(obj.spaceTypeId)) throw badRequest('Field "spaceTypeId" must be a valid UUID.');
  return { spaceTypeId: obj.spaceTypeId, slotStart: parseIso(obj.slotStart, 'slotStart') };
}

export function parseWalkInBody(raw: unknown): { label: string; spaceTypeId: string | null } {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['label', 'spaceTypeId']);
  const label = parseText(obj.label, 'label', 1, 40);
  // A label is a first name or "Hunter 3", never a phone number or an e-mail (privacy).
  if (/@|\d{7,}/.test(label.replace(/[\s-]/g, ''))) throw badRequest('Field "label" must be a first name or "Hunter 3", not contact details.');
  if (obj.spaceTypeId !== undefined && obj.spaceTypeId !== null && (typeof obj.spaceTypeId !== 'string' || !isUuid(obj.spaceTypeId))) {
    throw badRequest('Field "spaceTypeId" must be a valid UUID.');
  }
  return { label, spaceTypeId: (obj.spaceTypeId as string | null | undefined) ?? null };
}

export function parseRangeQuery(query: Record<string, unknown>): { from: string | null; to: string | null } {
  const one = (v: unknown, f: string) => (v === undefined ? null : parseIso(v, f));
  return { from: one(query.from, 'from'), to: one(query.to, 'to') };
}
