import type { Knex } from 'knex';
import db from '../../db/knex.js';
import { isoMicros, latestVacantUpdateSql, outdatedSql, summariseBuildingFreshness } from '../../lib/freshness.js';
import { escapeLike } from '../../lib/like.js';
import type { StorageDriver } from '../../lib/storage/index.js';
import {
  BUILDING_PROFILE_JOINS_SQL,
  BUILDING_PROFILE_SELECT_SQL,
  hasActiveMaintainerSql,
  photoUrls,
  toIndicators,
  toManagement,
  type BuildingProfileRow,
  type ManagementDesignation,
  type PhotoUrls,
  type VerificationIndicators,
} from '../../lib/public-catalogue.js';
import { access, type Access, type Viewer } from '../../lib/viewer.js';
import { pickFeaturedBuildings } from '../ads/featured.js';
import { ratingSummaries, type RatingSummary } from '../reviews/summary.js';
import { encodeSearchCursor, type SearchFilters } from './schemas.js';

export interface RentRange {
  currencyId: string;
  currencyCode: string;
  min: number;
  max: number;
}

export interface BuildingCard {
  id: string;
  name: string;
  area: { id: string; name: string };
  /** Exact pin as stored (BR-019 / G-06 default, matching PublicBuildingPage). */
  location: { latitude: number; longitude: number };
  coverPhoto: PhotoUrls | null;
  /**
   * FR-SRC-005: one range per currency over the building's Vacant space types (every space type has a rent);
   * over every live space type when the viewer sent `vacantOnly=false` or is a free viewer.
   */
  rent: { ranges: RentRange[] };
  management: ManagementDesignation;
  /** FR-VER-005: the lister's account and the building, kept apart. */
  verification: VerificationIndicators;
  /** Published reviews (design 03); `average` is null under the minimum review count. */
  rating: RatingSummary;
  /** The three keys below exist only for an entitled viewer (design 01 D9: omitted, never nulled). */
  /** Has a Vacant space type right now. */
  hasVacancy?: boolean;
  /** BR-030: latest update among the building's Vacant space types, ISO-8601 with microseconds. */
  latestUpdate?: string | null;
  outdated?: boolean;
}

export interface SearchPage {
  items: BuildingCard[];
  /** Page 1 only: paid placements (design 03). Built like `items` for the same viewer, never part of order, total or cursors. */
  featured: Array<BuildingCard & { label: 'featured' }>;
  nextCursor: string | null;
  total: number;
  access: Access;
}

/** `vacancy`: the viewer may see vacancy facts (an entitled viewer). The free mode's SQL never mentions them. */
export interface SearchMode {
  vacancy: boolean;
}

interface CandidateRow extends BuildingProfileRow {
  id: string;
  name: string;
  area_id: string;
  area_name: string;
  latitude: string;
  longitude: string;
  /** Entitled mode only. */
  latest_text?: string;
  min_rent: string | null;
  listed_text: string;
}

const KM_PER_DEGREE = 111.32;

function buildSearchConditions(f: SearchFilters, mode: SearchMode, ids?: readonly string[]): {
  lateral: string[];
  lowestRent: string;
  where: string[];
  bindings: Knex.RawBinding[];
} {
  const bindings: Knex.RawBinding[] = [];
  const bind = (value: Knex.RawBinding): string => {
    bindings.push(value);
    return '?';
  };

  // FR-SRC-002, FR-SRC-003: what a space type must satisfy to make its building match. In free mode (and with
  // vacantOnly=false) every live space type counts and `vacant_count` is not referenced at all, so the result
  // cannot depend on vacancies (design 01 section 7).
  const lateral: string[] = ['s.building_id = b.id', 's.removed_at IS NULL'];
  if (mode.vacancy && f.vacantOnly) lateral.push('s.vacant_count > 0');
  if (f.categoryId) lateral.push(`s.category_id = ${bind(f.categoryId)}`);
  if (f.currencyId) {
    // `bind` order must follow the order the placeholders appear in the SQL text.
    lateral.push(`s.currency_id = ${bind(f.currencyId)}`);
    if (f.rentMin !== null) lateral.push(`s.rent_amount >= ${bind(f.rentMin)}`);
    if (f.rentMax !== null) lateral.push(`s.rent_amount <= ${bind(f.rentMax)}`);
  }
  const lowestRent = f.currencyId ? 'min(s.rent_amount)' : 'NULL::numeric';

  const where: string[] = [`b.status = 'published'`];
  if (f.areaId) where.push(`b.area_id = ${bind(f.areaId)}`);
  if (f.radius) {
    // QP-02: bounding box (served by ix_buildings_published_latlng), then exact haversine.
    // shortcut: no antimeridian or polar wrap; fine for one country near the equator, revisit if
    // the platform ever covers other regions.
    const { lat, lng, radiusKm } = f.radius;
    const dLat = radiusKm / KM_PER_DEGREE;
    const dLng = radiusKm / (KM_PER_DEGREE * Math.max(Math.cos((lat * Math.PI) / 180), 0.01));
    where.push(
      `b.latitude BETWEEN ${bind(lat - dLat)} AND ${bind(lat + dLat)}`,
      `b.longitude BETWEEN ${bind(lng - dLng)} AND ${bind(lng + dLng)}`,
      `6371 * 2 * asin(sqrt(power(sin(radians(b.latitude::float8 - ${bind(lat)}::float8) / 2), 2)
        + cos(radians(${bind(lat)}::float8)) * cos(radians(b.latitude::float8))
        * power(sin(radians(b.longitude::float8 - ${bind(lng)}::float8) / 2), 2))) <= ${bind(radiusKm)}::float8`,
    );
  }
  if (f.management) where.push(`b.management_type = ${bind(f.management)}`);
  if (f.verifiedOnly) where.push(`b.verification_status = 'verified'`); // FR-SRC-004
  if (f.q) {
    // shortcut: a plain substring scan over published buildings; add a trigram index if the catalogue outgrows it.
    const pattern = `%${escapeLike(f.q)}%`;
    where.push(`(b.name ILIKE ${bind(pattern)} ESCAPE '\\' OR a.name ILIKE ${bind(pattern)} ESCAPE '\\')`);
  }
  where.push('u.n > 0', hasActiveMaintainerSql('b'));
  // Only for featured placements: the same filters, restricted to the placements' buildings (uuids from the database).
  if (ids) where.push(`b.id = ANY(${bind(`{${ids.join(',')}}`)}::uuid[])`);

  return { lateral, lowestRent, where, bindings };
}

/**
 * QP-01 (DATABASE_DESIGN §11.1): published buildings with at least one matching Vacant space type,
 * via a lateral aggregate over `ix_space_types_building_vacant`. `u.latest` is NULL exactly when no
 * Vacant type matches, which is BR-002. Keyset only; the cursor carries `latest::text` so
 * microseconds survive (§7.4). Exported so the performance test explains the very SQL that runs.
 *
 * Under a category or rent filter `latest` is the latest update among the MATCHING types, so the
 * order is "newest matching update first"; the card's own `latestUpdate` always covers every Vacant
 * type (BR-030).
 */
export function buildSearchQuery(f: SearchFilters, mode: SearchMode = { vacancy: true }, ids?: readonly string[]): { sql: string; bindings: Knex.RawBinding[] } {
  const { lateral, lowestRent, where, bindings } = buildSearchConditions(f, mode, ids);
  const bind = (value: Knex.RawBinding): string => {
    bindings.push(value);
    return '?';
  };

  // The vacancy sort needs `latest`; a free viewer never gets here (parseSearchQuery refuses sort=updated), and
  // buildSearchQuery refuses too, so no code path can select it in free mode.
  if (!mode.vacancy && f.sort === 'updated') throw new Error('sort=updated is not available in free mode');
  let orderBy = 'u.latest DESC, b.id DESC';
  const cursor = f.cursor;
  if (f.sort === 'listed') {
    orderBy = 'b.published_at DESC, b.id DESC';
    if (cursor?.kind === 'listed') where.push(`(b.published_at, b.id) < (${bind(cursor.t)}::timestamptz, ${bind(cursor.id)}::uuid)`);
  } else if (f.sort === 'name') {
    orderBy = 'lower(b.name) ASC, b.id ASC';
    if (cursor?.kind === 'name') where.push(`(lower(b.name), b.id) > (lower(${bind(cursor.n)}::text), ${bind(cursor.id)}::uuid)`);
  } else if (f.sort === 'updated') {
    if (cursor?.kind === 'updated') {
      where.push(`(u.latest, b.id) < (${bind(cursor.t)}::timestamptz, ${bind(cursor.id)}::uuid)`);
    }
  } else {
    // FR-SRC-006: lowest Vacant rent. A rent sort needs a currency, so every row has one.
    const asc = f.sort === 'rent_asc';
    orderBy = `u.min_rent ${asc ? 'ASC' : 'DESC'}, b.id DESC`;
    if (cursor?.kind === 'rent') {
      const op = asc ? '>' : '<';
      where.push(
        `(u.min_rent ${op} ${bind(cursor.r)}::numeric
          OR (u.min_rent = ${bind(cursor.r)}::numeric AND b.id < ${bind(cursor.id)}::uuid))`,
      );
    }
  }

  const sql = `
    SELECT b.id, b.name, b.area_id, a.name AS area_name, b.latitude::text AS latitude,
      b.longitude::text AS longitude, ${mode.vacancy ? 'u.latest::text AS latest_text,' : ''}
      b.published_at::text AS listed_text,
      u.min_rent::text AS min_rent, ${BUILDING_PROFILE_SELECT_SQL}
    FROM buildings b
    CROSS JOIN LATERAL (
      SELECT count(*)::int AS n, ${mode.vacancy ? 'max(s.last_confirmed_at) AS latest, ' : ''}${lowestRent} AS min_rent
      FROM space_types s
      WHERE ${lateral.join(' AND ')}
    ) u
    JOIN areas a ON a.id = b.area_id
    ${BUILDING_PROFILE_JOINS_SQL}
    WHERE ${where.join('\n      AND ')}
    ORDER BY ${orderBy}
    LIMIT ${bind(f.limit + 1)}`;
  return { sql, bindings };
}

/** Total matching buildings across all pages (ignores cursor, sort and limit). */
export function buildSearchCountQuery(f: SearchFilters, mode: SearchMode = { vacancy: true }): { sql: string; bindings: Knex.RawBinding[] } {
  const { lateral, where, bindings } = buildSearchConditions(f, mode);
  const sql = `
    SELECT count(*)::int AS total
    FROM buildings b
    CROSS JOIN LATERAL (
      SELECT count(*)::int AS n
      FROM space_types s
      WHERE ${lateral.join(' AND ')}
    ) u
    JOIN areas a ON a.id = b.area_id
    ${BUILDING_PROFILE_JOINS_SQL}
    WHERE ${where.join('\n      AND ')}`;
  return { sql, bindings };
}

interface RentGroupRow {
  building_id: string;
  currency_id: string;
  currency_code: string;
  min_rent: string;
  max_rent: string;
  /** Entitled mode only; null when the group has no Vacant space type. */
  all_outdated?: boolean | null;
  latest?: string | null;
  has_vacancy?: boolean;
}

/** FR-SRC-005: a range per currency over the building's space types of the page's set. */
export function summariseRent(
  groups: ReadonlyArray<Pick<RentGroupRow, 'currency_id' | 'currency_code' | 'min_rent' | 'max_rent'>>,
): BuildingCard['rent'] {
  const ranges = groups
    .map((g) => ({
      currencyId: g.currency_id,
      currencyCode: g.currency_code,
      min: Number(g.min_rent),
      max: Number(g.max_rent),
    }))
    .sort((a, b) => a.currencyCode.localeCompare(b.currencyCode));
  return { ranges };
}

/** QP-04: the cards of a page of candidate rows: rent ranges, cover, rating and (entitled only) freshness, each in one grouped read. */
async function toCards(page: CandidateRow[], f: SearchFilters, mode: SearchMode): Promise<BuildingCard[]> {
  if (page.length === 0) return [];
  const ids = page.map((r) => r.id);
  const groupQuery = db('space_types as s')
    .join('currencies as c', 'c.id', 's.currency_id')
    .whereIn('s.building_id', ids)
    .whereNull('s.removed_at')
    .groupBy('s.building_id', 's.currency_id', 'c.code')
    .select('s.building_id', 's.currency_id', 'c.code as currency_code', db.raw('min(s.rent_amount)::text AS min_rent'), db.raw('max(s.rent_amount)::text AS max_rent'));
  if (mode.vacancy) {
    if (f.vacantOnly) groupQuery.where('s.vacant_count', '>', 0);
    groupQuery.select(
      db.raw('bool_or(s.vacant_count > 0) AS has_vacancy'),
      db.raw(`bool_and(${outdatedSql('s')}) FILTER (WHERE s.vacant_count > 0) AS all_outdated`),
      db.raw(`${isoMicros(`(${latestVacantUpdateSql('s')})`)} AS latest`),
    );
  }
  const [groups, covers, ratings] = await Promise.all([
    groupQuery as unknown as Promise<RentGroupRow[]>,
    db('photos as p')
      .join('files as f', 'f.id', 'p.file_id')
      .whereIn('p.building_id', ids)
      .where('p.category', 'cover')
      .whereNull('p.removed_at')
      .select('p.building_id', 'f.public_id', 'f.storage_driver') as Promise<Array<{ building_id: string; public_id: string; storage_driver: StorageDriver }>>,
    ratingSummaries(ids),
  ]);
  const coverOf = new Map(covers.map((c) => [c.building_id, c]));

  return page.map((row): BuildingCard => {
    const own = groups.filter((g) => g.building_id === row.id);
    const cover = coverOf.get(row.id);
    const card: BuildingCard = {
      id: row.id,
      name: row.name,
      area: { id: row.area_id, name: row.area_name },
      location: { latitude: Number(row.latitude), longitude: Number(row.longitude) },
      coverPhoto: cover ? photoUrls(cover.public_id, cover.storage_driver) : null,
      rent: summariseRent(own),
      management: toManagement(row),
      verification: toIndicators(row),
      rating: ratings.get(row.id) ?? { average: null, count: 0 },
    };
    if (!mode.vacancy) return card;
    // Groups with a Vacant space type stand for "has Vacant types" (count 1).
    const { state, latestUpdate } = summariseBuildingFreshness(
      own.filter((g) => g.latest).map((g) => ({ vacantCount: 1, lastConfirmedAt: g.latest!, outdated: g.all_outdated ?? false })),
    );
    return { ...card, hasVacancy: own.some((g) => g.has_vacancy), latestUpdate, outdated: state === 'may_be_outdated' };
  });
}

/**
 * FR-SRC-001 to FR-SRC-006, BR-002, and the free/pass modes of design 01 section 7. `viewer` decides the mode:
 * an entitled viewer (switch off, staff, pass) gets today's results plus `hasVacancy`; a free viewer gets every
 * published building with a live space type, ordered and counted without any vacancy data, and no vacancy keys.
 * Page 1 (no cursor) also carries `featured[]` (design 03): the placements that match every filter, built by the
 * same `toCards` so a free viewer's featured cards carry no vacancy data either.
 */
export async function searchBuildings(filters: SearchFilters, viewer: Viewer): Promise<SearchPage> {
  const acc = await access(viewer);
  const mode: SearchMode = { vacancy: acc.vacancies };
  const f: SearchFilters = mode.vacancy ? filters : { ...filters, vacantOnly: false };
  const { sql, bindings } = buildSearchQuery(f, mode);
  const { sql: countSql, bindings: countBindings } = buildSearchCountQuery(f, mode);
  const [result, countResult] = await Promise.all([db.raw(sql, bindings), db.raw(countSql, countBindings)]);
  const total = Number((countResult.rows[0] as { total: number | string } | undefined)?.total ?? 0);
  const rows = result.rows as CandidateRow[];
  const page = rows.slice(0, f.limit);
  const last = page[page.length - 1];
  const nextCursor =
    rows.length > f.limit && last
      ? encodeSearchCursor(
          f.sort === 'updated'
            ? { kind: 'updated', t: last.latest_text!, id: last.id }
            : f.sort === 'listed'
              ? { kind: 'listed', t: last.listed_text, id: last.id }
              : f.sort === 'name'
                ? { kind: 'name', n: last.name, id: last.id }
                : { kind: 'rent', r: last.min_rent!, id: last.id }, // a rent sort needs a currency, so it is set
        )
      : null;

  const featured = f.cursor
    ? []
    : await pickFeaturedBuildings({
        areaId: f.radius ? null : f.areaId,
        matchBuildings: async (ids) => {
          const q = buildSearchQuery({ ...f, cursor: null, limit: ids.length }, mode, ids);
          return toCards(((await db.raw(q.sql, q.bindings)).rows as CandidateRow[]).slice(0, ids.length), f, mode);
        },
      });
  return { items: await toCards(page, f, mode), featured, nextCursor, total, access: acc };
}
