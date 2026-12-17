import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Knex } from 'knex';
import db from '../../db/knex.js';
import { getStorage, type StorageProvider, type StoredObject } from '../../lib/storage/index.js';
import { generateUuidV7 } from '../../lib/uuid.js';
import { execBun, ffmpegBin, ffprobeBin, parseProbe, posterArgs, probeArgs, transcodeArgs, type Exec } from '../../lib/video/ffmpeg.js';
import { videoLimits, type VideoLimits } from '../../lib/video/limits.js';
import { insertFile } from '../files/service.js';

/** A video that crashes the job this many times is given up on (a hard crash leaves it `processing`). */
export const MAX_ATTEMPTS = 3;

export interface ProcessDeps {
  /** Both injected so tests and CI need no ffmpeg and no storage. */
  exec?: Exec;
  storage?: StorageProvider;
  conn?: Knex;
  limits?: VideoLimits;
  workDir?: () => Promise<string>;
}

export type ProcessOutcome = { status: 'idle' } | { status: 'ready' | 'failed'; videoId: string; reason?: string };

interface Claimed {
  id: string;
  uploaded_by: string;
  source_key: string;
  source_file_id: string;
}

/** Marks a video failed, and asks for its source to be purged (purge-files deletes it and sets purged_at). */
async function fail(conn: Knex, video: Claimed, reason: string): Promise<ProcessOutcome> {
  await conn.transaction(async (trx) => {
    await trx('videos').where({ id: video.id, status: 'processing' }).update({ status: 'failed', fail_reason: reason });
    await trx('files').where({ id: video.source_file_id }).whereNull('purge_requested_at').update({ purge_requested_at: new Date() });
  });
  return { status: 'failed', videoId: video.id, reason };
}

/**
 * Takes the oldest `processing` video and turns it into a 720p mp4 plus a poster in the public bucket. One at
 * a time per host (the cron line holds a flock). Safe to repeat: keys are per video, the final update is a
 * compare-and-swap on `status = 'processing'`, and a video removed meanwhile has its new objects deleted again.
 */
export async function processNextVideo(deps: ProcessDeps = {}): Promise<ProcessOutcome> {
  const conn = deps.conn ?? db;
  const exec = deps.exec ?? execBun;
  const limits = deps.limits ?? videoLimits();

  await conn('videos').where({ status: 'processing' }).where('attempts', '>=', MAX_ATTEMPTS).update({ status: 'failed', fail_reason: 'processing_failed' });

  const claimed = await conn.transaction(async (trx) => {
    const row = (await trx('videos')
      .where({ status: 'processing' })
      .where('attempts', '<', MAX_ATTEMPTS)
      .whereNotNull('source_file_id')
      .orderBy('created_at')
      .forUpdate()
      .skipLocked()
      .first('id', 'uploaded_by', 'source_key', 'source_file_id')) as Claimed | undefined;
    if (row) await trx('videos').where({ id: row.id }).increment('attempts', 1);
    return row;
  });
  if (!claimed) return { status: 'idle' };

  const storage = deps.storage ?? getStorage();
  const dir = await (deps.workDir ?? (() => mkdtemp(join(tmpdir(), 'khunt-video-'))))();
  const uploaded: StoredObject[] = [];
  try {
    const source = join(dir, 'source');
    await storage.download({ driver: storage.driver, key: claimed.source_key, kind: 'video-source', visibility: 'restricted' }, source);

    const probeRun = await exec(ffprobeBin(), probeArgs(source));
    const probe = probeRun.code === 0 ? parseProbe(probeRun.stdout) : null;
    if (!probe) return await fail(conn, claimed, 'unreadable');
    if (probe.durationSeconds > limits.maxSeconds + 1) return await fail(conn, claimed, 'too_long');

    const out = join(dir, 'video.mp4');
    const poster = join(dir, 'poster.jpg');
    if ((await exec(ffmpegBin(), transcodeArgs(source, out))).code !== 0) return await fail(conn, claimed, 'transcode_failed');
    if ((await exec(ffmpegBin(), posterArgs(out, poster, probe.durationSeconds > 2 ? 1 : 0))).code !== 0) return await fail(conn, claimed, 'poster_failed');

    const prefix = storage.keyPrefix();
    uploaded.push(await storage.put({ key: `${prefix}/videos/${claimed.id}/video.mp4`, kind: 'video', visibility: 'public', body: { filePath: out }, mimeType: 'video/mp4', filename: 'video.mp4' }));
    uploaded.push(await storage.put({ key: `${prefix}/videos/${claimed.id}/poster`, kind: 'photo', visibility: 'public', body: Buffer.from(await Bun.file(poster).arrayBuffer()), mimeType: 'image/jpeg', filename: 'poster.jpg' }));
    const [video, posterObject] = uploaded as [StoredObject, StoredObject];

    const published = await conn.transaction(async (trx) => {
      const fileId = generateUuidV7();
      const posterFileId = generateUuidV7();
      await insertFile(trx, { fileId, uploadedBy: claimed.uploaded_by, filename: 'video.mp4', stored: video });
      await insertFile(trx, { fileId: posterFileId, uploadedBy: claimed.uploaded_by, filename: 'poster.webp', stored: posterObject });
      const changed = await trx('videos').where({ id: claimed.id, status: 'processing' }).update({
        status: 'ready', file_id: fileId, poster_file_id: posterFileId, duration_seconds: probe.durationSeconds,
        width_px: probe.width || null, height_px: probe.height || null, recorded_at: probe.recordedAt, fail_reason: null,
      });
      if (changed === 0) return false; // removed while processing
      await trx('files').where({ id: claimed.source_file_id }).whereNull('purge_requested_at').update({ purge_requested_at: new Date() });
      return true;
    });
    if (!published) {
      await Promise.all(uploaded.map((o) => storage.delete(o).catch(() => undefined)));
      return { status: 'failed', videoId: claimed.id, reason: 'removed' };
    }
    return { status: 'ready', videoId: claimed.id };
  } catch (err) {
    // A thrown error (network, storage) is retried by the next run, up to MAX_ATTEMPTS; objects already
    // uploaded are overwritten then, so they need no cleanup here.
    console.error(`process-videos: ${claimed.id} failed`, err);
    throw err;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
