import { badRequest } from '../../lib/http-error.js';
import { isUuid } from '../../lib/uuid.js';
import { asRecord, parseAmount, parseOptionalText, parseText, rejectUnknownFields, E164_REGEX } from '../../lib/validation.js';

export const AD_STATUSES = ['draft', 'active', 'paused', 'ended'] as const;
export type AdStatus = (typeof AD_STATUSES)[number];
export const AD_KINDS = ['campaigns', 'placements', 'providers'] as const;
export type AdKind = (typeof AD_KINDS)[number];
export const AD_ACTIONS = ['activate', 'pause', 'resume', 'end'] as const;
export type AdAction = (typeof AD_ACTIONS)[number];

const MAX_PRICE_KES = 10_000_000;

export function parseDate(value: unknown, field: string): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`)) || new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value) {
    throw badRequest(`Field "${field}" must be a date like 2026-12-31.`);
  }
  return value;
}

const uuid = (v: unknown, field: string): string => {
  if (typeof v !== 'string' || !isUuid(v)) throw badRequest(`Field "${field}" must be a valid UUID.`);
  return v;
};
const optional = <T>(v: unknown, parse: (x: unknown) => T): T | null | undefined => (v === undefined ? undefined : v === null ? null : parse(v));
const price = (v: unknown, field: string): number => {
  const n = parseAmount(v, field, { allowZero: true, max: MAX_PRICE_KES });
  if (!Number.isInteger(n)) throw badRequest(`Field "${field}" must be a whole number of shillings.`);
  return n;
};
const httpsUrl = (v: unknown): string => {
  const text = parseText(v, 'destinationUrl', 9, 2000);
  let parsed: URL;
  try {
    parsed = new URL(text);
  } catch {
    throw badRequest('Field "destinationUrl" must be a valid https address.');
  }
  if (parsed.protocol !== 'https:') throw badRequest('Field "destinationUrl" must start with https://.');
  return parsed.toString();
};

export interface CampaignFields {
  slotId?: string;
  advertiserName?: string;
  imageFileId?: string | null;
  destinationUrl?: string | null;
  language?: 'en' | 'sw' | 'any';
  startsOn?: string | null;
  endsOn?: string | null;
  monthlyPriceKes?: number;
  billingReference?: string | null;
  notes?: string | null;
}
const CAMPAIGN_FIELDS = ['slotId', 'advertiserName', 'imageFileId', 'destinationUrl', 'language', 'startsOn', 'endsOn', 'monthlyPriceKes', 'billingReference', 'notes'] as const;

export function parseCampaignFields(raw: unknown, creating: boolean): CampaignFields {
  const o = asRecord(raw);
  rejectUnknownFields(o, CAMPAIGN_FIELDS);
  const out: CampaignFields = {};
  if (o.slotId !== undefined) out.slotId = uuid(o.slotId, 'slotId');
  if (o.advertiserName !== undefined) out.advertiserName = parseText(o.advertiserName, 'advertiserName', 1, 150);
  const image = optional(o.imageFileId, (x) => uuid(x, 'imageFileId'));
  if (image !== undefined) out.imageFileId = image;
  const url = optional(o.destinationUrl, httpsUrl);
  if (url !== undefined) out.destinationUrl = url;
  if (o.language !== undefined) {
    if (o.language !== 'en' && o.language !== 'sw' && o.language !== 'any') throw badRequest('Field "language" must be "en", "sw" or "any".');
    out.language = o.language;
  }
  const s = optional(o.startsOn, (x) => parseDate(x, 'startsOn'));
  if (s !== undefined) out.startsOn = s;
  const e = optional(o.endsOn, (x) => parseDate(x, 'endsOn'));
  if (e !== undefined) out.endsOn = e;
  if (o.monthlyPriceKes !== undefined) out.monthlyPriceKes = price(o.monthlyPriceKes, 'monthlyPriceKes');
  const b = parseOptionalText(o.billingReference, 'billingReference', 200);
  if (b !== undefined) out.billingReference = b;
  const n = parseOptionalText(o.notes, 'notes', 2000);
  if (n !== undefined) out.notes = n;
  if (creating && (out.slotId === undefined || out.advertiserName === undefined)) throw badRequest('Fields "slotId" and "advertiserName" are required.');
  assertWindow(out.startsOn, out.endsOn);
  return out;
}

function assertWindow(startsOn: string | null | undefined, endsOn: string | null | undefined): void {
  if (startsOn && endsOn && endsOn < startsOn) throw badRequest('"endsOn" must not be before "startsOn".');
}

export interface PlacementFields {
  buildingId?: string | null;
  providerId?: string | null;
  areaId?: string;
  startsOn?: string | null;
  endsOn?: string | null;
  priceKesPerMonth?: number;
  freeUntil?: string | null;
  billingReference?: string | null;
  notes?: string | null;
}
const PLACEMENT_FIELDS = ['buildingId', 'providerId', 'areaId', 'startsOn', 'endsOn', 'priceKesPerMonth', 'freeUntil', 'billingReference', 'notes'] as const;

export function parsePlacementFields(raw: unknown, creating: boolean): PlacementFields {
  const o = asRecord(raw);
  rejectUnknownFields(o, PLACEMENT_FIELDS);
  const out: PlacementFields = {};
  const b = optional(o.buildingId, (x) => uuid(x, 'buildingId'));
  if (b !== undefined) out.buildingId = b;
  const p = optional(o.providerId, (x) => uuid(x, 'providerId'));
  if (p !== undefined) out.providerId = p;
  if (o.areaId !== undefined) out.areaId = uuid(o.areaId, 'areaId');
  const s = optional(o.startsOn, (x) => parseDate(x, 'startsOn'));
  if (s !== undefined) out.startsOn = s;
  const e = optional(o.endsOn, (x) => parseDate(x, 'endsOn'));
  if (e !== undefined) out.endsOn = e;
  if (o.priceKesPerMonth !== undefined) out.priceKesPerMonth = price(o.priceKesPerMonth, 'priceKesPerMonth');
  const f = optional(o.freeUntil, (x) => parseDate(x, 'freeUntil'));
  if (f !== undefined) out.freeUntil = f;
  const br = parseOptionalText(o.billingReference, 'billingReference', 200);
  if (br !== undefined) out.billingReference = br;
  const n = parseOptionalText(o.notes, 'notes', 2000);
  if (n !== undefined) out.notes = n;
  if (creating) {
    if ((out.buildingId ? 1 : 0) + (out.providerId ? 1 : 0) !== 1) throw badRequest('Send exactly one of "buildingId" and "providerId".');
    if (!out.areaId) throw badRequest('Field "areaId" is required.');
  } else if (out.buildingId !== undefined || out.providerId !== undefined) {
    throw badRequest('The building or provider of a placement cannot be changed. End it and create a new one.');
  }
  assertWindow(out.startsOn, out.endsOn);
  return out;
}

export interface ProviderFields {
  name?: string;
  categoryId?: string;
  description?: string | null;
  phone?: string;
  languages?: Array<'en' | 'sw'>;
  startsOn?: string | null;
  endsOn?: string | null;
  /** Areas to add. Provider areas can only be added: the delete policy allows no row removal. */
  areaIds?: string[];
}
const PROVIDER_FIELDS = ['name', 'categoryId', 'description', 'phone', 'languages', 'startsOn', 'endsOn', 'areaIds'] as const;

export function parseProviderFields(raw: unknown, creating: boolean): ProviderFields {
  const o = asRecord(raw);
  rejectUnknownFields(o, PROVIDER_FIELDS);
  const out: ProviderFields = {};
  if (o.name !== undefined) out.name = parseText(o.name, 'name', 1, 150);
  if (o.categoryId !== undefined) out.categoryId = uuid(o.categoryId, 'categoryId');
  const d = parseOptionalText(o.description, 'description', 1000);
  if (d !== undefined) out.description = d;
  if (o.phone !== undefined) {
    if (typeof o.phone !== 'string' || !E164_REGEX.test(o.phone)) throw badRequest('Field "phone" must be in international format, like +254712345678.');
    out.phone = o.phone;
  }
  if (o.languages !== undefined) {
    const l = o.languages;
    if (!Array.isArray(l) || l.length < 1 || l.length > 2 || l.some((x) => x !== 'en' && x !== 'sw') || new Set(l).size !== l.length) throw badRequest('Field "languages" must list "en", "sw" or both.');
    out.languages = l as Array<'en' | 'sw'>;
  }
  const s = optional(o.startsOn, (x) => parseDate(x, 'startsOn'));
  if (s !== undefined) out.startsOn = s;
  const e = optional(o.endsOn, (x) => parseDate(x, 'endsOn'));
  if (e !== undefined) out.endsOn = e;
  if (o.areaIds !== undefined) {
    if (!Array.isArray(o.areaIds) || o.areaIds.length > 50) throw badRequest('Field "areaIds" must be a list of up to 50 area ids.');
    out.areaIds = [...new Set(o.areaIds.map((x) => uuid(x, 'areaIds')))];
  }
  if (creating && (!out.name || !out.categoryId || !out.phone)) throw badRequest('Fields "name", "categoryId" and "phone" are required.');
  assertWindow(out.startsOn, out.endsOn);
  return out;
}

export function parseActionBody(raw: unknown, action: AdAction): { reason: string | null } {
  const o = asRecord(raw ?? {});
  rejectUnknownFields(o, ['reason']);
  const needs = action === 'pause' || action === 'end';
  if (needs && (typeof o.reason !== 'string' || o.reason.trim() === '')) throw badRequest('Field "reason" is required.', { code: 'REASON_REQUIRED' });
  return { reason: o.reason === undefined ? null : parseText(o.reason, 'reason', 1, 500) };
}

export interface AdListQuery {
  status: AdStatus | null;
  areaId: string | null;
  from: string | null;
  to: string | null;
  limit: number;
}

export function parseAdListQuery(q: Record<string, unknown>): AdListQuery {
  let status: AdStatus | null = null;
  if (q.status !== undefined) {
    if (typeof q.status !== 'string' || !(AD_STATUSES as readonly string[]).includes(q.status)) throw badRequest('Query "status" must be "draft", "active", "paused" or "ended".');
    status = q.status as AdStatus;
  }
  const limit = q.limit === undefined ? 100 : Number(q.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw badRequest('Query "limit" must be a whole number from 1 to 200.');
  return {
    status,
    areaId: q.area === undefined ? null : uuid(q.area, 'area'),
    from: q.from === undefined ? null : parseDate(q.from, 'from'),
    to: q.to === undefined ? null : parseDate(q.to, 'to'),
    limit,
  };
}

export function parseSlotPatch(raw: unknown): { listPriceKes?: number; isActive?: boolean } {
  const o = asRecord(raw);
  rejectUnknownFields(o, ['listPriceKes', 'isActive']);
  const out: { listPriceKes?: number; isActive?: boolean } = {};
  if (o.listPriceKes !== undefined) out.listPriceKes = price(o.listPriceKes, 'listPriceKes');
  if (o.isActive !== undefined) {
    if (typeof o.isActive !== 'boolean') throw badRequest('Field "isActive" must be true or false.');
    out.isActive = o.isActive;
  }
  if (Object.keys(out).length === 0) throw badRequest('Send "listPriceKes" or "isActive".');
  return out;
}

export function parseBannerQuery(q: Record<string, unknown>): { slot: string; language: 'en' | 'sw' } {
  if (typeof q.slot !== 'string' || !/^[a-z_]{1,40}$/.test(q.slot)) throw badRequest('Query "slot" is required.', { code: 'UNKNOWN_SLOT' });
  if (q.language !== undefined && q.language !== 'en' && q.language !== 'sw') throw badRequest('Query "language" must be "en" or "sw".');
  return { slot: q.slot, language: (q.language as 'en' | 'sw' | undefined) ?? 'en' };
}

export function parseAdEventBody(raw: unknown): { kind: 'click' | 'phone_tap'; type: 'featured_building' | 'featured_provider'; id: string } {
  const o = asRecord(raw);
  rejectUnknownFields(o, ['kind', 'type', 'id']);
  if (o.kind !== 'click' && o.kind !== 'phone_tap') throw badRequest('Field "kind" must be "click" or "phone_tap".');
  if (o.type !== 'featured_building' && o.type !== 'featured_provider') throw badRequest('Field "type" must be "featured_building" or "featured_provider".');
  return { kind: o.kind, type: o.type, id: uuid(o.id, 'id') };
}

export interface ReportQuery {
  type: 'campaign' | 'placement' | 'provider';
  id: string | null;
  from: string;
  to: string;
}

export const MAX_REPORT_DAYS = 366;

export function parseReportQuery(q: Record<string, unknown>, today: string): ReportQuery {
  if (q.type !== 'campaign' && q.type !== 'placement' && q.type !== 'provider') throw badRequest('Query "type" must be "campaign", "placement" or "provider".');
  const to = q.to === undefined ? today : parseDate(q.to, 'to');
  const from = q.from === undefined ? new Date(Date.parse(`${to}T00:00:00Z`) - 29 * 86_400_000).toISOString().slice(0, 10) : parseDate(q.from, 'from');
  if (from > to) throw badRequest('"from" must not be after "to".');
  if ((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 >= MAX_REPORT_DAYS) throw badRequest(`The range can be at most ${MAX_REPORT_DAYS} days.`);
  return { type: q.type, id: q.id === undefined ? null : uuid(q.id, 'id'), from, to };
}
