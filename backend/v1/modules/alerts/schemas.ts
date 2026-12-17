import { badRequest } from '../../lib/http-error.js';
import { asRecord, parseAmount, rejectUnknownFields } from '../../lib/validation.js';
import { isUuid } from '../../lib/uuid.js';

export const MAX_LIVE_ALERTS = 5;

/** What an alert matches: an area OR a circle, plus optional category and fixed-rent range in one currency. */
export interface AlertCriteria {
  areaId: string | null;
  lat: number | null;
  lng: number | null;
  radiusKm: number | null;
  rentMin: number | null;
  rentMax: number | null;
  currencyId: string | null;
  categoryId: string | null;
}

const FIELDS = ['areaId', 'lat', 'lng', 'radiusKm', 'rentMin', 'rentMax', 'currencyId', 'categoryId'] as const;
const MAX_RENT = 999_999_999_999;

const nullable = <T>(v: unknown, parse: (x: unknown) => T): T | null | undefined => (v === undefined ? undefined : v === null ? null : parse(v));
const uuid = (name: string) => (x: unknown) => {
  if (typeof x !== 'string' || !isUuid(x)) throw badRequest(`Field "${name}" must be a valid UUID.`);
  return x;
};
const num = (name: string, min: number, max: number) => (x: unknown) => {
  if (typeof x !== 'number' || !Number.isFinite(x) || x < min || x > max) throw badRequest(`Field "${name}" must be a number from ${min} to ${max}.`);
  return x;
};

/** The fields that were sent (null clears one). Merging with the stored alert and `assertCriteria` come after. */
export function parseCriteriaFields(obj: Record<string, unknown>): Partial<AlertCriteria> {
  const out: Partial<AlertCriteria> = {};
  const set = <K extends keyof AlertCriteria>(k: K, v: AlertCriteria[K] | undefined) => {
    if (v !== undefined) out[k] = v;
  };
  set('areaId', nullable(obj.areaId, uuid('areaId')));
  set('lat', nullable(obj.lat, num('lat', -90, 90)));
  set('lng', nullable(obj.lng, num('lng', -180, 180)));
  set('radiusKm', nullable(obj.radiusKm, num('radiusKm', 0.5, 25)));
  set('rentMin', nullable(obj.rentMin, (x) => parseAmount(x, 'rentMin', { allowZero: true, max: MAX_RENT })));
  set('rentMax', nullable(obj.rentMax, (x) => parseAmount(x, 'rentMax', { allowZero: true, max: MAX_RENT })));
  set('currencyId', nullable(obj.currencyId, uuid('currencyId')));
  set('categoryId', nullable(obj.categoryId, uuid('categoryId')));
  return out;
}

export function assertCriteria(c: AlertCriteria): void {
  const circle = [c.lat, c.lng, c.radiusKm];
  const anyCircle = circle.some((v) => v !== null);
  if (anyCircle && circle.some((v) => v === null)) throw badRequest('A radius needs "lat", "lng" and "radiusKm" together.', { code: 'RADIUS_INCOMPLETE' });
  if ((c.areaId !== null) === anyCircle) throw badRequest('Choose an area or a radius around a point, not both and not neither.', { code: 'AREA_OR_RADIUS' });
  if ((c.rentMin !== null || c.rentMax !== null) && c.currencyId === null) throw badRequest('A rent range needs "currencyId".', { code: 'CURRENCY_REQUIRED' });
  if (c.rentMin !== null && c.rentMax !== null && c.rentMin > c.rentMax) throw badRequest('"rentMin" must not be above "rentMax".');
}

export const emptyCriteria = (): AlertCriteria => ({ areaId: null, lat: null, lng: null, radiusKm: null, rentMin: null, rentMax: null, currencyId: null, categoryId: null });

export function parseCreateAlertBody(raw: unknown): AlertCriteria {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, FIELDS);
  const criteria = { ...emptyCriteria(), ...parseCriteriaFields(obj) };
  assertCriteria(criteria);
  return criteria;
}

export function parsePatchAlertBody(raw: unknown): { isActive?: boolean; fields: Partial<AlertCriteria> } {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, [...FIELDS, 'isActive']);
  if (obj.isActive !== undefined && typeof obj.isActive !== 'boolean') throw badRequest('Field "isActive" must be true or false.');
  const fields = parseCriteriaFields(obj);
  if (obj.isActive === undefined && Object.keys(fields).length === 0) throw badRequest('Send at least one field to change.');
  return { ...(obj.isActive !== undefined ? { isActive: obj.isActive as boolean } : {}), fields };
}

export function parseUnsubscribeBody(raw: unknown): { alertId: string; token: string } {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['alertId', 'token']);
  if (typeof obj.alertId !== 'string' || !isUuid(obj.alertId) || typeof obj.token !== 'string' || obj.token.length === 0 || obj.token.length > 200) {
    throw badRequest('The unsubscribe link is not valid.', { code: 'UNSUBSCRIBE_TOKEN_INVALID' });
  }
  return { alertId: obj.alertId, token: obj.token };
}
