import type { Knex } from 'knex';
import db from '../../db/knex.js';
import { EVENT_STORAGE_BUDGET, notifyAdminsOnce } from '../../lib/notify.js';
import { storageCaps } from '../../lib/video/limits.js';

export interface StorageUsage {
  bytesByDriver: Record<string, number>;
  totalBytes: number;
  softCapBytes: number;
  /** Admin notifications written by this run (0 when under the cap or already announced this month). */
  notified: number;
}

const gb = (bytes: number) => Math.round((bytes / 1024 ** 3) * 10) / 10;

/**
 * Sums the stored files (R2 free tier is 10 GB, the budget is about 40 GB) and, at the soft cap, tells every
 * Admin once per month (N-70). New video uploads stop at soft cap + 5 GB (modules/videos/service.ts).
 */
export async function checkStorageUsage(conn: Knex = db, now: Date = new Date()): Promise<StorageUsage> {
  const rows = (await conn('files').whereNull('purged_at').groupBy('storage_driver').select('storage_driver').sum('size_bytes as total')) as Array<{ storage_driver: string; total: string }>;
  const bytesByDriver = Object.fromEntries(rows.map((r) => [r.storage_driver, Number(r.total)]));
  const totalBytes = Object.values(bytesByDriver).reduce((a, b) => a + b, 0);
  const { softBytes, hardBytes } = storageCaps();

  let notified = 0;
  if (totalBytes >= softBytes) {
    notified = await conn.transaction((trx) =>
      notifyAdminsOnce(trx, EVENT_STORAGE_BUDGET, `soft-cap:${now.toISOString().slice(0, 7)}`, {
        usedGb: gb(totalBytes), softCapGb: gb(softBytes), hardCapGb: gb(hardBytes),
      }),
    );
  }
  return { bytesByDriver, totalBytes, softCapBytes: softBytes, notified };
}
