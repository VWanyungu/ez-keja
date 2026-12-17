import type { Knex } from 'knex';
import db from '../../db/knex.js';
import { writeAudit } from '../../lib/audit.js';
import { conflict, forbidden, HttpError, notFound, serviceUnavailable } from '../../lib/http-error.js';
import { loadBuildingAccess } from '../../lib/maintainer.js';
import { assertPubliclyAvailable, availabilitySelectSql, type AvailabilityRow } from '../../lib/public-catalogue.js';
import { videosForBuildings, type VideoTour } from '../../lib/public-videos.js';
import { getStorage, type ImageUrls, type ObjectRef, type StorageProvider } from '../../lib/storage/index.js';
import { generateUuidV7 } from '../../lib/uuid.js';
import { sniffVideo } from '../../lib/video/mp4.js';
import { storageCaps, videoLimits, type VideoLimits } from '../../lib/video/limits.js';
import type { AuthContext } from '../../middlewares/auth.js';
import { insertFile } from '../files/service.js';
import type { CreateVideoInput } from './schemas.js';

const TICKET_TTL_SECONDS = 600;
/** An `uploading` row older than this no longer counts toward the per-building cap (the client gave up). */
const STALE_UPLOAD_HOURS = 1;

export type VideoStatus = 'uploading' | 'processing' | 'ready' | 'failed' | 'removed';

export interface VideoItem {
  id: string;
  buildingId: string;
  spaceTypeId: string | null;
  title: string | null;
  status: VideoStatus;
  failReason: string | null;
  durationSeconds: number | null;
  recordedAt: Date | null;
  sortOrder: number;
  createdAt: Date;
  poster: ImageUrls | null;
  url: string | null;
}

interface VideoRow {
  id: string;
  building_id: string;
  space_type_id: string | null;
  title: string | null;
  status: VideoStatus;
  fail_reason: string | null;
  source_key: string;
  source_file_id: string | null;
  file_id: string | null;
  poster_file_id: string | null;
  duration_seconds: number | null;
  recorded_at: Date | null;
  sort_order: number;
  uploaded_by: string;
  created_at: Date;
}

type Conn = Knex | Knex.Transaction;

/** BR9: agents (not caretakers) and Admins film; landlords and caretakers only view. */
export function assertCanUpload(auth: AuthContext): void {
  const may = auth.roles.includes('admin') || (auth.roles.includes('agent') && auth.profile.agentType === 'agent');
  if (!may) throw forbidden('Only agents and Admins can add video tours.', { code: 'VIDEO_UPLOAD_FORBIDDEN' });
}

function sourceRefOf(storage: StorageProvider, row: Pick<VideoRow, 'source_key'>): ObjectRef {
  return storage.videoMode === 'self'
    ? { driver: storage.driver, key: row.source_key, kind: 'video-source', visibility: 'restricted' }
    : { driver: storage.driver, key: row.source_key, kind: 'video', visibility: 'public' };
}

async function toItem(conn: Conn, row: VideoRow): Promise<VideoItem> {
  let poster: ImageUrls | null = null;
  let url: string | null = null;
  if (row.status === 'ready' && row.file_id) {
    const tour = (await videosForBuildings([row.building_id], conn)).get(row.building_id)?.find((v) => v.id === row.id);
    poster = tour?.poster ?? null;
    url = tour?.url ?? null;
  }
  return {
    id: row.id, buildingId: row.building_id, spaceTypeId: row.space_type_id, title: row.title, status: row.status,
    failReason: row.fail_reason, durationSeconds: row.duration_seconds, recordedAt: row.recorded_at,
    sortOrder: row.sort_order, createdAt: row.created_at, poster, url,
  };
}

async function loadVideo(conn: Conn, videoId: string): Promise<VideoRow> {
  const row = (await conn('videos').where({ id: videoId }).whereNot({ status: 'removed' }).first()) as VideoRow | undefined;
  if (!row) throw notFound('Video not found.', { code: 'VIDEO_NOT_FOUND' });
  return row;
}

async function storedBytes(conn: Conn): Promise<number> {
  const row = (await conn('files').whereNull('purged_at').sum('size_bytes as total').first()) as { total: string | null } | undefined;
  return Number(row?.total ?? 0);
}

export async function createVideo(
  auth: AuthContext,
  buildingId: string,
  input: CreateVideoInput,
  limits: VideoLimits = videoLimits(),
): Promise<{ video: VideoItem; upload: Awaited<ReturnType<StorageProvider['presignUpload']>> }> {
  assertCanUpload(auth);
  const access = await loadBuildingAccess(auth, buildingId);
  if (access.status === 'withdrawn') {
    throw conflict('This building is withdrawn. Reopen it before adding videos.', { code: 'BUILDING_WITHDRAWN' });
  }
  if (input.spaceTypeId) {
    const unit = await db('space_types').where({ id: input.spaceTypeId, building_id: buildingId }).whereNull('removed_at').first('id');
    if (!unit) throw notFound('Space type not found in this building.', { code: 'SPACE_TYPE_NOT_FOUND' });
  }
  if ((await storedBytes(db)) >= storageCaps().hardBytes) {
    throw serviceUnavailable('Video uploads are paused: the storage budget is used up.', { code: 'STORAGE_BUDGET' });
  }

  const storage = getStorage();
  const videoId = generateUuidV7();
  const self = storage.videoMode === 'self';
  const key = self ? `${storage.keyPrefix()}/uploads/${videoId}/source` : `${storage.keyPrefix()}/videos/${videoId}/video`;
  const upload = await storage.presignUpload({
    key, kind: self ? 'video-source' : 'video', visibility: self ? 'restricted' : 'public',
    mimeType: input.contentType, maxBytes: limits.maxBytes, ttlSeconds: TICKET_TTL_SECONDS,
  });

  const row = await db.transaction(async (trx) => {
    await trx('buildings').where({ id: buildingId }).forUpdate().first('id');
    const cutoff = new Date(Date.now() - STALE_UPLOAD_HOURS * 3_600_000);
    const count = (await trx('videos')
      .where({ building_id: buildingId })
      .where((q) => q.whereIn('status', ['processing', 'ready']).orWhere((u) => u.where({ status: 'uploading' }).where('created_at', '>', cutoff)))
      .count('* as n')
      .first()) as { n: string };
    if (Number(count.n) >= limits.maxPerBuilding) {
      throw conflict(`This building already has ${limits.maxPerBuilding} video tours. Remove one first.`, { code: 'VIDEO_LIMIT' });
    }
    const [inserted] = (await trx('videos')
      .insert({
        id: videoId, building_id: buildingId, space_type_id: input.spaceTypeId, title: input.title, status: 'uploading',
        source_key: key, consent_confirmed_at: new Date(), uploaded_by: auth.user.id,
      })
      .returning('*')) as VideoRow[];
    await writeAudit(trx, {
      actorUserId: auth.user.id, actorType: access.actsAsStaff ? 'staff' : 'user', action: 'video.add',
      objectType: 'video', objectId: videoId, buildingId, changes: { spaceTypeId: input.spaceTypeId, sizeBytes: input.sizeBytes },
    });
    return inserted!;
  });
  return { video: await toItem(db, row), upload };
}

async function failVideo(storage: StorageProvider, row: VideoRow, reason: string): Promise<void> {
  await storage.delete(sourceRefOf(storage, row)).catch((err) => console.error('videos: could not remove a rejected upload', err));
  await db('videos').where({ id: row.id, status: 'uploading' }).update({ status: 'failed', fail_reason: reason });
}

/** Called by the client after its direct upload: checks the object, then queues it (or, in dev, publishes it). */
export async function completeVideo(
  auth: AuthContext,
  videoId: string,
  limits: VideoLimits = videoLimits(),
): Promise<VideoItem> {
  assertCanUpload(auth);
  const row = await loadVideo(db, videoId);
  if (row.uploaded_by !== auth.user.id && !auth.roles.includes('admin')) {
    throw forbidden('Only the uploader or an Admin can finish this upload.', { code: 'NOT_THE_UPLOADER' });
  }
  if (row.status === 'processing' || row.status === 'ready') return toItem(db, row);
  if (row.status !== 'uploading') {
    throw conflict('This upload can no longer be completed. Start a new one.', { code: 'VIDEO_NOT_COMPLETABLE' });
  }

  const storage = getStorage();
  const ref = sourceRefOf(storage, row);
  const head = await storage.head(ref);
  if (!head) throw conflict('The file has not arrived in storage yet. Upload it, then complete again.', { code: 'UPLOAD_MISSING' });

  if (head.bytes > limits.maxBytes) {
    await failVideo(storage, row, 'too_large');
    throw new HttpError(413, `The video is too large. The limit is ${limits.maxBytes} bytes.`, { code: 'FILE_TOO_LARGE' });
  }

  const self = storage.videoMode === 'self';
  let mime: string | null;
  let format: string;
  if (self) {
    // Magic bytes: an `ftyp` box with a known brand. ffprobe in the job is the real check.
    mime = sniffVideo(await storage.readRange(ref, 0, 31));
    format = mime === 'video/quicktime' ? 'mov' : 'mp4';
  } else {
    // Cloudinary opened the file itself (it only accepts real video under resource_type video).
    format = head.format ?? '';
    mime = format === 'mp4' ? 'video/mp4' : format === 'mov' ? 'video/quicktime' : null;
  }
  if (!mime) {
    await failVideo(storage, row, 'unsupported_type');
    throw new HttpError(415, 'The file is not an MP4 or QuickTime video.', { code: 'FILE_TYPE_MISMATCH' });
  }
  if (!self && head.durationSeconds !== undefined && head.durationSeconds > limits.maxSeconds) {
    await failVideo(storage, row, 'too_long');
    throw new HttpError(422, `The video is too long. The limit is ${limits.maxSeconds} seconds.`, { code: 'VIDEO_TOO_LONG' });
  }

  await db.transaction(async (trx) => {
    const fileId = generateUuidV7();
    await insertFile(trx, {
      fileId, uploadedBy: row.uploaded_by, filename: `video.${format}`,
      stored: { ...ref, mimeType: mime!, format, bytes: head.bytes, width: head.width ?? null, height: head.height ?? null },
    });
    const update = self
      ? { status: 'processing', source_file_id: fileId }
      : { status: 'ready', file_id: fileId, duration_seconds: Math.max(1, Math.ceil(head.durationSeconds ?? 1)), width_px: head.width ?? null, height_px: head.height ?? null };
    const changed = await trx('videos').where({ id: row.id, status: 'uploading' }).update(update);
    if (changed === 0) throw conflict('This upload was already completed.', { code: 'VIDEO_NOT_COMPLETABLE' });
  });
  return toItem(db, await loadVideo(db, videoId));
}

export async function listBuildingVideos(auth: AuthContext, buildingId: string): Promise<VideoItem[]> {
  await loadBuildingAccess(auth, buildingId);
  const rows = (await db('videos').where({ building_id: buildingId }).whereNot({ status: 'removed' }).orderBy('sort_order').orderBy('created_at')) as VideoRow[];
  return Promise.all(rows.map((r) => toItem(db, r)));
}

export async function updateVideo(auth: AuthContext, videoId: string, patch: { title?: string | null; sortOrder?: number }): Promise<VideoItem> {
  assertCanUpload(auth);
  const row = await loadVideo(db, videoId);
  const access = await loadBuildingAccess(auth, row.building_id);
  const updates: Record<string, unknown> = {};
  if (patch.title !== undefined) updates.title = patch.title;
  if (patch.sortOrder !== undefined) updates.sort_order = patch.sortOrder;
  await db.transaction(async (trx) => {
    await trx('videos').where({ id: videoId }).update(updates);
    await writeAudit(trx, {
      actorUserId: auth.user.id, actorType: access.actsAsStaff ? 'staff' : 'user', action: 'video.update',
      objectType: 'video', objectId: videoId, buildingId: row.building_id, changes: patch,
    });
  });
  return toItem(db, await loadVideo(db, videoId));
}

/** Removal asks for the files to be purged at once (not after 30 days like photos): stored video costs money. */
export async function removeVideo(auth: AuthContext, videoId: string, reason: string | null): Promise<{ id: string; removedAt: Date }> {
  assertCanUpload(auth);
  const row = await loadVideo(db, videoId);
  const access = await loadBuildingAccess(auth, row.building_id);
  if (access.actsAsStaff && !reason) {
    throw forbidden('A reason is required when an Admin removes a video.', { code: 'REASON_REQUIRED' });
  }
  const removedAt = new Date();
  await db.transaction(async (trx) => {
    await trx('videos').where({ id: videoId }).update({ status: 'removed', removed_at: removedAt, removed_by: auth.user.id, removed_reason: reason, fail_reason: null });
    await trx('files')
      .whereIn('id', [row.source_file_id, row.file_id, row.poster_file_id].filter((id): id is string => id !== null))
      .whereNull('purge_requested_at')
      .update({ purge_requested_at: removedAt });
    await writeAudit(trx, {
      actorUserId: auth.user.id, actorType: access.actsAsStaff ? 'staff' : 'user', action: 'video.remove',
      objectType: 'video', objectId: videoId, buildingId: row.building_id, changes: { reason },
    });
  });
  if (row.status === 'uploading') {
    // No files row exists yet, so nothing else will ever delete a raw upload; the bucket lifecycle is the backstop.
    const storage = getStorage();
    await storage.delete(sourceRefOf(storage, row)).catch(() => undefined);
  }
  return { id: videoId, removedAt };
}

/** GET /buildings/:id/video-tours: public, ready videos of a building that is on display. */
export async function listPublicVideoTours(buildingId: string): Promise<VideoTour[]> {
  const row = (await db('buildings as b').where('b.id', buildingId).first(db.raw(availabilitySelectSql('b')))) as AvailabilityRow | undefined;
  assertPubliclyAvailable(row);
  return (await videosForBuildings([buildingId])).get(buildingId) ?? [];
}
