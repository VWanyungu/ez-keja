import type { Knex } from 'knex';
import db from '../db/knex.js';
import { getStorage, refOfFile, type ImageUrls, type StorageDriver } from './storage/index.js';

export interface VideoTour {
  id: string;
  title: string | null;
  /** The unit (space type) the tour shows, or null for the building as a whole. */
  unitId: string | null;
  durationSeconds: number;
  recordedAt: Date | null;
  poster: ImageUrls | null;
  url: string;
}

interface Row {
  id: string;
  building_id: string;
  space_type_id: string | null;
  title: string | null;
  duration_seconds: number;
  recorded_at: Date | null;
  v_driver: StorageDriver;
  v_key: string;
  v_format: string;
  p_driver: StorageDriver | null;
  p_key: string | null;
}

/**
 * Ready video tours per building, in display order. The public pages embed this (one call per page, release 2
 * phase B wiring). Each file resolves its provider by its own `storage_driver`.
 */
export async function videosForBuildings(
  buildingIds: readonly string[],
  conn: Knex | Knex.Transaction = db,
): Promise<Map<string, VideoTour[]>> {
  const out = new Map<string, VideoTour[]>();
  if (buildingIds.length === 0) return out;
  const rows = (await conn('videos as v')
    .join('files as f', 'f.id', 'v.file_id')
    .leftJoin('files as p', 'p.id', 'v.poster_file_id')
    .where('v.status', 'ready')
    .whereIn('v.building_id', buildingIds as string[])
    .whereNull('f.purged_at')
    .orderBy('v.sort_order')
    .orderBy('v.created_at')
    .select(
      'v.id', 'v.building_id', 'v.space_type_id', 'v.title', 'v.duration_seconds', 'v.recorded_at',
      'f.storage_driver as v_driver', 'f.public_id as v_key', 'f.format as v_format',
      'p.storage_driver as p_driver', 'p.public_id as p_key',
    )) as Row[];

  for (const r of rows) {
    const video = getStorage(r.v_driver);
    const videoRef = refOfFile({ storage_driver: r.v_driver, public_id: r.v_key, resource_type: 'video', delivery_type: 'upload', format: r.v_format });
    const poster =
      r.p_driver && r.p_key
        ? getStorage(r.p_driver).imageUrls({ driver: r.p_driver, key: r.p_key, kind: 'photo', visibility: 'public' })
        : video.videoPosterUrls(videoRef);
    const list = out.get(r.building_id) ?? [];
    list.push({ id: r.id, title: r.title, unitId: r.space_type_id, durationSeconds: r.duration_seconds, recordedAt: r.recorded_at, poster, url: video.mediaUrl(videoRef) });
    out.set(r.building_id, list);
  }
  return out;
}
