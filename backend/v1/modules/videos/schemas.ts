import { badRequest, HttpError } from '../../lib/http-error.js';
import { asRecord, parseOptionalText, parseRequiredUuid, rejectUnknownFields } from '../../lib/validation.js';
import { VIDEO_MIME_TYPES, type VideoLimits, type VideoMime } from '../../lib/video/limits.js';
import { parseUploadFilename } from '../files/schemas.js';

export interface CreateVideoInput {
  filename: string;
  contentType: VideoMime;
  sizeBytes: number;
  title: string | null;
  spaceTypeId: string | null;
}

export function parseCreateVideoBody(raw: unknown, limits: VideoLimits): CreateVideoInput {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['filename', 'contentType', 'sizeBytes', 'title', 'spaceTypeId', 'consent']);

  if (obj.consent !== true) {
    throw badRequest('Confirm that the landlord permits filming and that no identifiable people appear ("consent": true).', { code: 'CONSENT_REQUIRED' });
  }
  const contentType = typeof obj.contentType === 'string' ? obj.contentType.trim().toLowerCase() : '';
  if (!(VIDEO_MIME_TYPES as readonly string[]).includes(contentType)) {
    throw new HttpError(415, `Unsupported video type. Allowed: ${VIDEO_MIME_TYPES.join(', ')}.`, { code: 'UNSUPPORTED_MEDIA_TYPE' });
  }
  const size = obj.sizeBytes;
  if (typeof size !== 'number' || !Number.isInteger(size) || size < 1) throw badRequest('Field "sizeBytes" must be a positive whole number.');
  if (size > limits.maxBytes) {
    throw new HttpError(413, `The video is too large. The limit is ${limits.maxBytes} bytes.`, { code: 'FILE_TOO_LARGE' });
  }
  return {
    filename: parseUploadFilename(obj.filename, 'video'),
    contentType: contentType as VideoMime,
    sizeBytes: size,
    title: parseOptionalText(obj.title, 'title', 80) ?? null,
    spaceTypeId: obj.spaceTypeId === undefined || obj.spaceTypeId === null ? null : parseRequiredUuid(obj.spaceTypeId, 'spaceTypeId'),
  };
}

export function parsePatchVideoBody(raw: unknown): { title?: string | null; sortOrder?: number } {
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['title', 'sortOrder']);
  const patch: { title?: string | null; sortOrder?: number } = {};
  const title = parseOptionalText(obj.title, 'title', 80);
  if (title !== undefined) patch.title = title;
  if (obj.sortOrder !== undefined) {
    if (typeof obj.sortOrder !== 'number' || !Number.isInteger(obj.sortOrder) || obj.sortOrder < 0 || obj.sortOrder > 32000) {
      throw badRequest('Field "sortOrder" must be a whole number from 0 to 32000.');
    }
    patch.sortOrder = obj.sortOrder;
  }
  if (Object.keys(patch).length === 0) throw badRequest('Provide "title" and/or "sortOrder".');
  return patch;
}

export function parseRemoveVideoBody(raw: unknown): { reason: string | null } {
  if (raw === undefined || raw === null) return { reason: null };
  const obj = asRecord(raw);
  rejectUnknownFields(obj, ['reason']);
  const reason = parseOptionalText(obj.reason, 'reason', 500);
  return { reason: reason ?? null };
}
