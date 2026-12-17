import { describe, expect, it } from 'bun:test';
import express, { type ErrorRequestHandler, type RequestHandler } from 'express';
import type { Server } from 'node:http';
import { encodeCursor } from '../../lib/keyset.js';
import { makeViewer } from '../../lib/viewer.js';
import { createSearchRouter } from './routes.js';
import { encodeRentCursor, parseSearchQuery, type SearchFilters } from './schemas.js';
import { buildSearchCountQuery, buildSearchQuery, summariseRent } from './service.js';

const AREA = '019363c8-1234-7000-8000-0000000000a1';
const CURRENCY = '019363c8-1234-7000-8000-0000000000e1';
const BUILDING = '019363c8-1234-7000-8000-0000000000b1';

const refused = (query: Record<string, string>) => {
  try {
    parseSearchQuery(query);
  } catch (err) {
    return err as { status: number; code?: string };
  }
  return null;
};

describe('parseSearchQuery', () => {
  it('defaults to newest update first with 20 per page', () => {
    expect(parseSearchQuery({})).toMatchObject({ sort: 'updated', limit: 20, verifiedOnly: false, cursor: null });
  });

  it('reads every filter', () => {
    const f = parseSearchQuery({
      areaId: AREA, categoryId: AREA, currencyId: CURRENCY, rentMin: '7000', rentMax: '9500.50',
      management: 'agent', verifiedOnly: 'true', sort: 'rent_desc', limit: '5',
    });
    expect(f).toMatchObject({
      areaId: AREA, currencyId: CURRENCY, rentMin: 7000, rentMax: 9500.5,
      management: 'agent', verifiedOnly: true, sort: 'rent_desc', limit: 5,
    });
    expect(parseSearchQuery({ lat: '-1.28', lng: '36.8', radiusKm: '2.5' }).radius).toEqual({ lat: -1.28, lng: 36.8, radiusKm: 2.5 });
  });

  it('reads and trims the text query, and refuses a blank or over-long one', () => {
    expect(parseSearchQuery({}).q).toBeNull();
    expect(parseSearchQuery({ q: '  Ngong Hills ' }).q).toBe('Ngong Hills');
    expect(refused({ q: '   ' })?.status).toBe(400);
    expect(refused({ q: 'x'.repeat(101) })?.status).toBe(400);
  });

  it('refuses a rent sort without a currency (FR-SRC-006)', () => {
    expect(refused({ sort: 'rent_asc' })).toMatchObject({ status: 400, code: 'SORT_REQUIRES_CURRENCY' });
    expect(refused({ sort: 'rent_desc' })).toMatchObject({ status: 400, code: 'SORT_REQUIRES_CURRENCY' });
    expect(refused({ sort: 'rent_asc', currencyId: CURRENCY })).toBeNull();
  });

  it('refuses rent filters without a currency, area plus radius, and a partial radius', () => {
    expect(refused({ rentMin: '1' })?.code).toBe('CURRENCY_REQUIRED');
    expect(refused({ rentMax: '1' })?.code).toBe('CURRENCY_REQUIRED');
    expect(refused({ areaId: AREA, lat: '1', lng: '1', radiusKm: '1' })?.code).toBe('AREA_OR_RADIUS');
    expect(refused({ lat: '1', radiusKm: '1' })?.code).toBe('RADIUS_INCOMPLETE');
  });

  it('refuses unknown, repeated and malformed values', () => {
    const bad: Array<Record<string, string>> = [{ nope: '1' }, { areaId: 'x' }, { limit: '0' }, { limit: '51' }, { rentMin: 'abc' }, { currencyId: CURRENCY, rentMin: '5', rentMax: '1' }, { radiusKm: '51', lat: '1', lng: '1' }, { verifiedOnly: 'yes' }, { management: 'x' }, { sort: 'x' }, { cursor: '!!' }];
    for (const query of bad) {
      expect(refused(query)?.status).toBe(400);
    }
    expect(() => parseSearchQuery({ areaId: [AREA, AREA] } as never)).toThrow();
  });

  it('reads the cursor for the sort in use and refuses the other one', () => {
    const updated = encodeCursor({ t: '2026-11-20 10:00:00.123456+00', id: BUILDING });
    expect(parseSearchQuery({ cursor: updated }).cursor).toEqual({ kind: 'updated', t: '2026-11-20 10:00:00.123456+00', id: BUILDING });
    const rent = encodeRentCursor({ r: '7000.00', id: BUILDING });
    expect(parseSearchQuery({ currencyId: CURRENCY, sort: 'rent_asc', cursor: rent }).cursor).toEqual({ kind: 'rent', r: '7000.00', id: BUILDING });
    expect(refused({ currencyId: CURRENCY, sort: 'rent_asc', cursor: Buffer.from(JSON.stringify({ r: null, id: BUILDING })).toString('base64url') })?.status).toBe(400);
    expect(refused({ currencyId: CURRENCY, sort: 'rent_asc', cursor: updated })?.status).toBe(400);
    expect(refused({ cursor: rent })?.status).toBe(400);
  });
});

describe('buildSearchQuery (QP-01)', () => {
  const filters = (extra: Partial<SearchFilters> = {}): SearchFilters => ({ ...parseSearchQuery({}), ...extra });

  it('is a lateral join keyed on Vacant, non-removed space types, with no OFFSET', () => {
    const { sql, bindings } = buildSearchQuery(filters({ areaId: AREA }));
    expect(sql).toContain('CROSS JOIN LATERAL');
    expect(sql).toContain('s.building_id = b.id AND s.removed_at IS NULL AND s.vacant_count > 0');
    expect(sql).toContain('u.n > 0');
    expect(sql).toContain('ORDER BY u.latest DESC, b.id DESC');
    expect(sql).not.toMatch(/offset/i);
    expect(bindings).toEqual([AREA, 21]);
  });

  it('binds in the order the placeholders appear, whatever filters are on', () => {
    const { sql, bindings } = buildSearchQuery(
      filters({ areaId: AREA, categoryId: 'cat', currencyId: 'cur', rentMin: 1, rentMax: 2, management: 'agent', limit: 7, cursor: { kind: 'updated', t: 'T', id: 'I' } }),
    );
    expect(sql.match(/\?/g)!.length).toBe(bindings.length);
    expect(bindings).toEqual(['cat', 'cur', 1, 2, AREA, 'agent', 'T', 'I', 8]);
    expect(sql).toContain('s.rent_amount >= ?');
    expect(sql).toContain('s.rent_amount <= ?');
  });

  it('matches the text on building or area name, escaped, between the other filters and the cursor', () => {
    const { sql, bindings } = buildSearchQuery(filters({ areaId: AREA, q: '50%_off', cursor: { kind: 'updated', t: 'T', id: 'I' } }));
    expect(sql).toContain(`b.name ILIKE ? ESCAPE '\\' OR a.name ILIKE ? ESCAPE '\\'`);
    expect(sql.match(/\?/g)!.length).toBe(bindings.length);
    expect(bindings).toEqual([AREA, '%50\\%\\_off%', '%50\\%\\_off%', 'T', 'I', 21]);
  });

  it('uses a bounding box and then the exact haversine for a radius', () => {
    const { sql, bindings } = buildSearchQuery(filters({ radius: { lat: -1.3, lng: 36.8, radiusKm: 2 } }));
    expect(sql).toContain('b.latitude BETWEEN');
    expect(sql).toContain('asin(sqrt(');
    expect(sql.match(/\?/g)!.length).toBe(bindings.length);
    const [latLow, latHigh] = bindings as number[];
    expect(latHigh! - latLow!).toBeCloseTo((2 * 2) / 111.32, 5);
  });

  it('orders by lowest rent with the id as tie-break', () => {
    const asc = buildSearchQuery(filters({ currencyId: CURRENCY, sort: 'rent_asc' })).sql;
    const desc = buildSearchQuery(filters({ currencyId: CURRENCY, sort: 'rent_desc' })).sql;
    expect(asc).toContain('ORDER BY u.min_rent ASC, b.id DESC');
    expect(desc).toContain('ORDER BY u.min_rent DESC, b.id DESC');
  });

  it('builds a count query with all filter bindings and no cursor, order or limit', () => {
    const { sql, bindings } = buildSearchCountQuery(
      filters({ areaId: AREA, categoryId: 'cat', limit: 7, cursor: { kind: 'updated', t: 'T', id: 'I' } }),
    );
    expect(sql).toContain('SELECT count(*)::int AS total');
    expect(sql).not.toMatch(/order by|limit/i);
    expect(sql.match(/\?/g)!.length).toBe(bindings.length);
    expect(bindings).toEqual(['cat', AREA]);
  });
});

describe('search modes (design 01 section 7)', () => {
  const free = { entitled: false, loggedIn: true };
  const base = () => parseSearchQuery({}, free);
  const filters = (extra: Partial<SearchFilters> = {}): SearchFilters => ({ ...base(), ...extra });
  const FREE = { vacancy: false };

  it('defaults: entitled gets sort=updated and vacantOnly=true, free gets sort=listed and no vacancy filter', () => {
    expect(parseSearchQuery({})).toMatchObject({ sort: 'updated', vacantOnly: true });
    expect(parseSearchQuery({ vacantOnly: 'false' })).toMatchObject({ sort: 'updated', vacantOnly: false });
    expect(parseSearchQuery({}, free)).toMatchObject({ sort: 'listed', vacantOnly: false });
    expect(parseSearchQuery({ vacantOnly: 'false', sort: 'name' }, free)).toMatchObject({ sort: 'name', vacantOnly: false });
  });

  it('a free viewer who asks for vacancy facts gets 403 PASS_REQUIRED; a guest gets 401', () => {
    for (const q of [{ sort: 'updated' }, { vacantOnly: 'true' }]) {
      const err = (() => { try { parseSearchQuery(q, free); } catch (e) { return e as { status: number; code: string; data: unknown }; } })();
      expect(err).toMatchObject({ status: 403, code: 'PASS_REQUIRED', data: { requirement: 'vacancies', loggedIn: true } });
      expect(() => parseSearchQuery(q, { entitled: false, loggedIn: false })).toThrow(expect.objectContaining({ status: 401 }));
    }
  });

  it('accepts the new sorts and their cursors for everyone, and rejects a rent cursor on them', () => {
    const listed = encodeCursor({ t: '2026-11-20 10:00:00.123456+00', id: BUILDING });
    expect(parseSearchQuery({ sort: 'listed', cursor: listed }, free).cursor).toEqual({ kind: 'listed', t: '2026-11-20 10:00:00.123456+00', id: BUILDING });
    const name = Buffer.from(JSON.stringify({ n: 'Acacia Court', id: BUILDING })).toString('base64url');
    expect(parseSearchQuery({ sort: 'name', cursor: name }).cursor).toEqual({ kind: 'name', n: 'Acacia Court', id: BUILDING });
    expect(refused({ sort: 'name', cursor: encodeRentCursor({ r: '1.00', id: BUILDING }) })?.status).toBe(400);
    expect(parseSearchQuery({ sort: 'name' }).sort).toBe('name'); // no currency needed
    expect(refused({ sort: 'rent_desc' })?.status).toBe(400);
  });

  it('free SQL never mentions vacancies: no vacant_count, no last_confirmed_at, no latest, in the page or the count', () => {
    for (const f of [filters(), filters({ sort: 'name' }), filters({ currencyId: CURRENCY, sort: 'rent_asc', rentMin: 1 })]) {
      for (const { sql } of [buildSearchQuery(f, FREE), buildSearchCountQuery(f, FREE)]) {
        expect(sql).not.toMatch(/vacant|last_confirmed|latest/i);
        expect(sql).toContain('s.removed_at IS NULL');
      }
    }
    expect(buildSearchQuery(filters(), FREE).sql).toContain('ORDER BY b.published_at DESC, b.id DESC');
    expect(buildSearchQuery(filters({ sort: 'name' }), FREE).sql).toContain('ORDER BY lower(b.name) ASC, b.id ASC');
    expect(() => buildSearchQuery(filters({ sort: 'updated' }), FREE)).toThrow();
  });

  it('even a vacantOnly=true filter cannot reach the free SQL', () => {
    expect(buildSearchQuery(filters({ vacantOnly: true }), FREE).sql).not.toMatch(/vacant/i);
  });

  it('entitled with vacantOnly=false counts every live space type', () => {
    const all = buildSearchQuery({ ...parseSearchQuery({ vacantOnly: 'false' }) }, { vacancy: true }).sql;
    expect(all).not.toContain('s.vacant_count > 0');
    expect(all).toContain('max(s.last_confirmed_at) AS latest');
  });

  it('keyset conditions bind in order for the listed and name sorts', () => {
    const listed = buildSearchQuery(filters({ areaId: AREA, cursor: { kind: 'listed', t: 'T', id: 'I' } }), FREE);
    expect(listed.sql).toContain('(b.published_at, b.id) < (?::timestamptz, ?::uuid)');
    expect(listed.bindings).toEqual([AREA, 'T', 'I', 21]);
    const name = buildSearchQuery(filters({ sort: 'name', cursor: { kind: 'name', n: 'N', id: 'I' } }), FREE);
    expect(name.sql).toContain('(lower(b.name), b.id) > (lower(?::text), ?::uuid)');
    expect(name.bindings).toEqual(['N', 'I', 21]);
  });
});

describe('summariseRent (FR-SRC-005)', () => {
  const group = (code: string, min: string, max: string) => ({ currency_id: code, currency_code: code, min_rent: min, max_rent: max });

  it('gives one range per currency', () => {
    expect(summariseRent([group('USD', '50.00', '50.00'), group('KES', '7000.00', '9500.00')])).toEqual({
      ranges: [
        { currencyId: 'KES', currencyCode: 'KES', min: 7000, max: 9500 },
        { currencyId: 'USD', currencyCode: 'USD', min: 50, max: 50 },
      ],
    });
  });
});

describe('search router', () => {
  const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
    res.status(typeof err?.status === 'number' ? err.status : 500).json({ code: err?.code });
  };

  async function start(searchBuildings: (filters: SearchFilters, viewer: unknown) => Promise<unknown>, optionalAuth?: RequestHandler, viewer?: RequestHandler) {
    const app = express();
    app.use(createSearchRouter({ optionalAuth: optionalAuth ?? ((_req, _res, next) => next()), viewer, searchBuildings: searchBuildings as never }));
    app.use(errorHandler);
    const server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    return { server, url: `http://127.0.0.1:${(server.address() as { port: number }).port}` };
  }

  it('passes parsed filters to the service and wraps the page in the envelope', async () => {
    let seen: SearchFilters | null = null;
    const { server, url } = await start(async (filters) => {
      seen = filters;
      return { items: [], nextCursor: null };
    });
    const res = await fetch(`${url}/search/buildings?areaId=${AREA}&limit=3`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'success', data: { items: [], nextCursor: null }, message: 'Search results' });
    expect(seen).toMatchObject({ areaId: AREA, limit: 3 });
    expect((await fetch(`${url}/search/buildings?sort=rent_asc`)).status).toBe(400);
    server.close();
  });

  it('parses for the viewer it is given: a free viewer gets the free defaults and a 403 for vacancy asks', async () => {
    let seen: SearchFilters | null = null;
    const freeViewer: RequestHandler = (req, _res, next) => {
      req.viewer = makeViewer({ passRequired: true, loggedIn: true, userId: 'u' });
      next();
    };
    const { server, url } = await start(async (filters) => {
      seen = filters;
      return { items: [] };
    }, undefined, freeViewer);
    expect((await fetch(`${url}/search/buildings`)).status).toBe(200);
    expect(seen).toMatchObject({ sort: 'listed', vacantOnly: false });
    const refused = await fetch(`${url}/search/buildings?sort=updated`);
    expect(refused.status).toBe(403);
    expect(await refused.json()).toEqual({ code: 'PASS_REQUIRED' });
    server.close();
  });
});
