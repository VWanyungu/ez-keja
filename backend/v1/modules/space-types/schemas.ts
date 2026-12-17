import { badRequest } from '../../lib/http-error.js';
import {
  asRecord,
  parseAmount,
  parseOptionalText,
  parseRequiredUuid,
  parseText,
  parseVersion,
  parseWholeNumber,
  rejectUnknownFields,
} from '../../lib/validation.js';

const MAX_MONEY = 999_999_999_999.99; // numeric(14,2)
const MAX_SIZE_SQM = 999_999.99; // numeric(8,2)
export const MAX_VACANT_COUNT = 1_000_000;

const parseRent = (value: unknown) => parseAmount(value, 'rentAmount', { allowZero: false, max: MAX_MONEY });
const parseDeposit = (value: unknown) => parseAmount(value, 'depositAmount', { allowZero: true, max: MAX_MONEY });
const parseSize = (value: unknown) => parseAmount(value, 'sizeSqm', { allowZero: false, max: MAX_SIZE_SQM });

export interface CreateSpaceTypeInput {
  name: string;
  categoryId: string;
  rentAmount: number;
  currencyId: string;
  depositAmount: number;
  sizeSqm: number | null;
  vacantCount: number;
}

const CREATE_FIELDS = [
  'name', 'categoryId', 'rentAmount', 'currencyId', 'depositAmount', 'sizeSqm', 'vacantCount',
] as const;

export function parseCreateSpaceTypeBody(raw: unknown): CreateSpaceTypeInput {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, CREATE_FIELDS);
  return {
    name: parseText(obj.name, 'name', 1, 100),
    categoryId: parseRequiredUuid(obj.categoryId, 'categoryId'),
    rentAmount: parseRent(obj.rentAmount),
    currencyId: parseRequiredUuid(obj.currencyId, 'currencyId'),
    depositAmount: parseDeposit(obj.depositAmount),
    sizeSqm: obj.sizeSqm === undefined || obj.sizeSqm === null ? null : parseSize(obj.sizeSqm),
    vacantCount: parseWholeNumber(obj.vacantCount, 'vacantCount', 0, MAX_VACANT_COUNT),
  };
}

export interface PatchSpaceTypeInput {
  version: number;
  name?: string;
  categoryId?: string;
  rentAmount?: number;
  currencyId?: string;
  depositAmount?: number;
  sizeSqm?: number | null;
}

export function parsePatchSpaceTypeBody(raw: unknown): PatchSpaceTypeInput {
  const obj = asRecord(raw);
  if (obj.vacantCount !== undefined) {
    throw badRequest('The vacant count is not changed by editing a space type.', { code: 'COUNT_NOT_EDITABLE' });
  }
  rejectUnknownFields(obj, ['version', ...CREATE_FIELDS]);
  const patch: PatchSpaceTypeInput = { version: parseVersion(obj.version) };

  if (obj.name !== undefined) patch.name = parseText(obj.name, 'name', 1, 100);
  if (obj.categoryId !== undefined) patch.categoryId = parseRequiredUuid(obj.categoryId, 'categoryId');
  if (obj.rentAmount !== undefined) patch.rentAmount = parseRent(obj.rentAmount);
  if (obj.currencyId !== undefined) patch.currencyId = parseRequiredUuid(obj.currencyId, 'currencyId');
  if (obj.depositAmount !== undefined) patch.depositAmount = parseDeposit(obj.depositAmount);
  if (obj.sizeSqm !== undefined) patch.sizeSqm = obj.sizeSqm === null ? null : parseSize(obj.sizeSqm);

  if (Object.keys(patch).length === 1) throw badRequest('Provide at least one field to change.');
  return patch;
}

export interface RestoreSpaceTypeInput {
  vacantCount: number;
  /** A new name, needed when a live space type has taken the old one (TX-14). */
  name: string | null;
}

export function parseRestoreSpaceTypeBody(raw: unknown): RestoreSpaceTypeInput {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['vacantCount', 'name']);
  const name = parseOptionalText(obj.name, 'name', 100);
  if (name !== undefined && name !== null && name.length < 1) throw badRequest('Field "name" cannot be empty.');
  return {
    vacantCount: parseWholeNumber(obj.vacantCount, 'vacantCount', 0, MAX_VACANT_COUNT),
    name: name ?? null,
  };
}

export function parseIncludeRemoved(value: unknown): boolean {
  if (value === undefined) return false;
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw badRequest('Query "includeRemoved" must be "true" or "false".');
}
