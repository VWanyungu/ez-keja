import { createHash } from 'node:crypto';
import type { Knex } from 'knex';
import db from '../../db/knex.js';
import { NAIROBI_TODAY_SQL, readSettings } from '../../lib/engagement-settings.js';
import { hasActiveMaintainerSql } from '../../lib/public-catalogue.js';
import { bump, nairobiToday } from './metrics.js';

type Conn = Knex | Knex.Transaction;

/**
 * Functions for the search and services pages (phase B wiring, see "Implementation notes" in
 * Documentation/architecture/release2/03-engagement-advertising.md). They live here so `modules/search`,
 * `modules/public-pages` and `lib/public-catalogue.ts` (other owners) only call them, and none of them touches `items`,
 * `total`, order or cursors of search.
 */

const POOL = 200;
const dayKey = (id: string, date: string): string => createHash('md5').update(`${id}${date}`).digest('hex');

/**
 * Featured buildings for page 1 of a search.
 *  - Candidates: active placements of published buildings with an active maintainer, whose area is the search area
 *    (`areaId`), or, with a radius or no area, any area. Fewest impressions today first, then id.
 *  - `matchBuildings(ids)` is the caller's own search run restricted to those ids: it must return the cards of the ids
 *    that match EVERY search filter (so a featured building never breaks a filter), and, for a free viewer, cards with
 *    no vacancy data. The cards come back in the candidate order with `label: 'featured'`.
 *  - At most `featured_max_per_search` (3). An impression is counted for each one returned (served is accepted).
 */
export async function pickFeaturedBuildings<T extends { id: string }>(opts: {
  areaId: string | null;
  matchBuildings: (buildingIds: string[]) => Promise<T[]>;
  conn?: Conn;
}): Promise<Array<T & { label: 'featured' }>> {
  const conn = opts.conn ?? db;
  const { featured_max_per_search: max } = await readSettings(conn, { featured_max_per_search: 3 });
  const { rows } = (await conn.raw(
    `SELECT p.id AS placement_id, p.building_id
       FROM featured_placements p
       JOIN buildings b ON b.id = p.building_id AND b.area_id = p.area_id
       LEFT JOIN ad_daily_metrics m ON m.placement_id = p.id AND m.metric_date = ${NAIROBI_TODAY_SQL}
      WHERE p.status = 'active' AND ${NAIROBI_TODAY_SQL} BETWEEN p.starts_on AND p.ends_on
        AND b.status = 'published' AND ${hasActiveMaintainerSql('b')}
        AND (?::uuid IS NULL OR p.area_id = ?::uuid)
      ORDER BY COALESCE(m.impressions, 0), p.id LIMIT ${POOL}`,
    [opts.areaId, opts.areaId],
  )) as { rows: Array<{ placement_id: string; building_id: string }> };
  if (rows.length === 0 || max < 1) return [];
  const cards = await opts.matchBuildings([...new Set(rows.map((r) => r.building_id))]);
  const byId = new Map(cards.map((c) => [c.id, c]));
  const picked: Array<{ card: T; placementId: string }> = [];
  for (const r of rows) {
    const card = byId.get(r.building_id);
    if (card && picked.length < max) picked.push({ card, placementId: r.placement_id });
  }
  for (const p of picked) await bump(conn, { placement_id: p.placementId }, 'impressions');
  return picked.map((p) => ({ ...p.card, label: 'featured' as const }));
}

/** `provider id -> placement id` of the active placements showing today, for active providers; with `areaId`, only that area's. */
export async function featuredProviderPlacements(areaId: string | null, conn: Conn = db): Promise<Map<string, string>> {
  const { rows } = (await conn.raw(
    `SELECT DISTINCT ON (p.provider_id) p.provider_id, p.id AS placement_id
       FROM featured_placements p
       JOIN service_providers sp ON sp.id = p.provider_id AND sp.status = 'active'
      WHERE p.status = 'active' AND ${NAIROBI_TODAY_SQL} BETWEEN p.starts_on AND p.ends_on
        AND (?::uuid IS NULL OR p.area_id = ?::uuid)
      ORDER BY p.provider_id, p.starts_on, p.id`,
    [areaId, areaId],
  )) as { rows: Array<{ provider_id: string; placement_id: string }> };
  return new Map(rows.map((r) => [r.provider_id, r.placement_id]));
}

export type WithFeatured<T> = T & { featured: boolean; label: 'featured' | null };

/**
 * Pure: within each category (categories keep the order the caller already put them in), featured providers come first,
 * rotated daily by `md5(id || date)` so no one is always on top; the rest keep their order. Unfeatured providers
 * (the free listing) get no label.
 */
export function orderFeaturedProviders<T extends { id: string }>(providers: readonly T[], featuredIds: ReadonlySet<string>, categoryOf: (p: T) => string, date: string): Array<WithFeatured<T>> {
  const groups = new Map<string, T[]>();
  for (const p of providers) groups.set(categoryOf(p), [...(groups.get(categoryOf(p)) ?? []), p]);
  const out: Array<WithFeatured<T>> = [];
  for (const group of groups.values()) {
    const featured = group.filter((p) => featuredIds.has(p.id)).sort((a, b) => (dayKey(a.id, date) < dayKey(b.id, date) ? -1 : 1));
    for (const p of featured) out.push({ ...p, featured: true, label: 'featured' });
    for (const p of group) if (!featuredIds.has(p.id)) out.push({ ...p, featured: false, label: null });
  }
  return out;
}

/** The services page in one call: marks and orders `providers`, and counts an impression for each featured one shown. */
export async function applyFeaturedProviders<T extends { id: string }>(
  providers: readonly T[],
  opts: { areaId: string | null; categoryOf: (p: T) => string; conn?: Conn },
): Promise<Array<WithFeatured<T>>> {
  const conn = opts.conn ?? db;
  if (providers.length === 0) return [];
  const placements = await featuredProviderPlacements(opts.areaId, conn);
  const shown = new Set(providers.map((p) => p.id));
  const featured = new Set([...placements.keys()].filter((id) => shown.has(id)));
  for (const id of featured) await bump(conn, { placement_id: placements.get(id)! }, 'impressions');
  return orderFeaturedProviders(providers, featured, opts.categoryOf, await nairobiToday(conn));
}

/**
 * Click or phone tap on a featured card (POST /ads/events). Counts against the earliest active placement of the subject
 * showing today; a provider's phone tap also counts on the provider itself. Returns false when nothing is featured.
 */
export async function recordFeaturedEvent(type: 'featured_building' | 'featured_provider', id: string, kind: 'click' | 'phone_tap', conn: Conn = db): Promise<boolean> {
  const col = type === 'featured_building' ? 'building_id' : 'provider_id';
  const row = (await conn('featured_placements')
    .where({ [col]: id, status: 'active' })
    .whereRaw(`${NAIROBI_TODAY_SQL} BETWEEN starts_on AND ends_on`)
    .orderBy([{ column: 'starts_on' }, { column: 'id' }])
    .first('id')) as { id: string } | undefined;
  if (!row) return false;
  const column = kind === 'click' ? 'clicks' : 'phone_taps';
  await bump(conn, { placement_id: row.id }, column);
  if (type === 'featured_provider' && kind === 'phone_tap') await bump(conn, { provider_id: id }, 'phone_taps');
  return true;
}
