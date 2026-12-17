import type { Knex } from 'knex';
import db from '../db/knex.js';

type Conn = Knex | Knex.Transaction;

/** `settings` values by key; a missing row falls back to the default given, so a fresh database still works. */
export async function readSettings<K extends string>(conn: Conn = db, defaults: Record<K, number>): Promise<Record<K, number>> {
  const keys = Object.keys(defaults) as K[];
  const rows = (await conn('settings').whereIn('key', keys).select('key', 'value')) as Array<{ key: K; value: number }>;
  const out = { ...defaults };
  for (const r of rows) out[r.key] = r.value;
  return out;
}

/** The Africa/Nairobi calendar date as SQL (Kenya has no DST), for ad eligibility and daily caps. */
export const NAIROBI_TODAY_SQL = "(now() AT TIME ZONE 'Africa/Nairobi')::date";
