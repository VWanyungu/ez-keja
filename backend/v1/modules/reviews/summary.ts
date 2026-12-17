import type { Knex } from 'knex';
import db from '../../db/knex.js';
import { readSettings } from '../../lib/engagement-settings.js';

type Conn = Knex | Knex.Transaction;

export interface RatingSummary {
  /** Mean to one decimal; null until the building has `review_min_for_average` published reviews. */
  average: number | null;
  count: number;
}

export interface RatingDistribution extends RatingSummary {
  /** Reviews per star, keys 1 to 5. */
  distribution: Record<1 | 2 | 3 | 4 | 5, number>;
}

export const REVIEW_MIN_DEFAULT = 3;

/** Pure: the mean to one decimal, or null when too few reviews to publish an average (design 03 section 3.3). */
export const averageOf = (sum: number, count: number, min: number): number | null => (count >= min && count > 0 ? Math.round((sum / count) * 10) / 10 : null);

/**
 * For search cards and public pages (phase B wiring, design 03 "Implementation notes"): the rating of many buildings in
 * ONE grouped read over the published reviews, no cache table. A building with no reviews is absent from the map: use
 * `?? { average: null, count: 0 }`.
 */
export async function ratingSummaries(buildingIds: readonly string[], conn: Conn = db): Promise<Map<string, RatingSummary>> {
  const out = new Map<string, RatingSummary>();
  if (buildingIds.length === 0) return out;
  const { review_min_for_average: min } = await readSettings(conn, { review_min_for_average: REVIEW_MIN_DEFAULT });
  const rows = (await conn('building_reviews')
    .whereIn('building_id', [...new Set(buildingIds)])
    .where({ status: 'published' })
    .groupBy('building_id')
    .select('building_id', conn.raw('count(*)::int AS n'), conn.raw('sum(rating)::int AS total'))) as Array<{ building_id: string; n: number; total: number }>;
  for (const r of rows) out.set(r.building_id, { average: averageOf(r.total, r.n, min), count: r.n });
  return out;
}

export async function ratingDistribution(buildingId: string, conn: Conn = db): Promise<RatingDistribution> {
  const { review_min_for_average: min } = await readSettings(conn, { review_min_for_average: REVIEW_MIN_DEFAULT });
  const rows = (await conn('building_reviews')
    .where({ building_id: buildingId, status: 'published' })
    .groupBy('rating')
    .select('rating', conn.raw('count(*)::int AS n'))) as Array<{ rating: number; n: number }>;
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } as RatingDistribution['distribution'];
  let count = 0;
  let sum = 0;
  for (const r of rows) {
    distribution[r.rating as 1 | 2 | 3 | 4 | 5] = r.n;
    count += r.n;
    sum += r.n * r.rating;
  }
  return { average: averageOf(sum, count, min), count, distribution };
}
