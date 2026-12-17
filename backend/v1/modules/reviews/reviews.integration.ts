import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import db from '../../db/knex.js';
import { mailTestAddress } from '../../lib/mail-test-address.js';
import { call, makeArea, referenceData, register, seedBuilding, startApp, stopApp, type Account, type Body } from '../search/search-fixtures.js';
import { ratingSummaries } from './summary.js';

beforeAll(startApp);
afterAll(stopApp);

let tag = 0;
const email = (name: string) => mailTestAddress(`rv-${name}-${Date.now()}-${(tag += 1)}`);
const HOUR = 3_600_000;

describe('ratings and reviews (PostgreSQL integration)', () => {
  let landlord: Account;
  let admin: Account;
  let ref: Awaited<ReturnType<typeof referenceData>>;
  let areaId: string;

  beforeAll(async () => {
    landlord = await register(email('landlord'), 'landlord', `+2547${String(Date.now()).slice(-8)}`);
    const login = await call('POST', '/auth/login', null, { email: 'admin@khunt.local', password: 'password' });
    admin = { id: login.body.data.user.id, token: login.body.data.tokens.accessToken };
    ref = await referenceData();
    areaId = await makeArea('Reviews area');
  });

  const building = (status: 'published' | 'draft' = 'published') =>
    seedBuilding({ areaId, listerId: landlord.id, status, types: [{ categoryId: ref.categoryA, currencyId: ref.kes, vacant: 1, rentAmount: 9000 }] });

  /** A hunter whose account is a day old, optionally with an accepted viewing that finished `hoursAgo` hours ago. */
  const hunter = async (name: string, opts: { old?: boolean } = {}) => {
    const h = await register(email(name), 'client');
    if (opts.old !== false) await db('profiles').where({ user_id: h.id }).update({ created_at: db.raw("now() - interval '3 days'") });
    return h;
  };
  const viewed = async (h: Account, typeId: string, hoursAgo = 5, status = 'accepted') => {
    const [row] = await db('viewing_requests')
      .insert({ space_type_id: typeId, client_id: h.id, requested_for: new Date(Date.now() - hoursAgo * HOUR), status, responded_by: landlord.id, responded_at: db.fn.now() })
      .returning('id');
    return row.id as string;
  };
  const review = (h: Account, buildingId: string, body: Record<string, unknown> = { rating: 4, body: 'Clean and quiet, caretaker was helpful.' }) =>
    call('PUT', `/buildings/${buildingId}/reviews`, h.token, body);

  it('shows published reviews and a summary to a Guest, with the average hidden under three reviews', async () => {
    const b = await building();
    expect((await call('GET', `/buildings/${b.id}/reviews`, null)).body.data).toMatchObject({ summary: { average: null, count: 0, distribution: { 1: 0, 5: 0 } }, items: [], nextCursor: null });
    for (const [i, rating] of [5, 4, 4].entries()) {
      const h = await hunter(`list${i}`);
      await viewed(h, b.typeIds[0]!);
      expect((await review(h, b.id, { rating })).status).toBe(201);
      if (i === 1) expect((await call('GET', `/buildings/${b.id}/reviews`, null)).body.data.summary).toMatchObject({ average: null, count: 2 });
    }
    const res = await call('GET', `/buildings/${b.id}/reviews?limit=2`, null);
    expect(res.body.data.summary).toEqual({ average: 4.3, count: 3, distribution: { 1: 0, 2: 0, 3: 0, 4: 2, 5: 1 } });
    expect(res.body.data.items).toHaveLength(2);
    const next = await call('GET', `/buildings/${b.id}/reviews?limit=2&cursor=${res.body.data.nextCursor}`, null);
    expect(next.body.data.items).toHaveLength(1);
    expect(next.body.data.nextCursor).toBeNull();
    expect((await call('GET', `/buildings/${b.id}/reviews?cursor=junk`, null)).status).toBe(400);
    expect((await call('GET', `/buildings/${(await building('draft')).id}/reviews`, null)).status).toBe(404);
    // the grouped read for cards
    const sums = await ratingSummaries([b.id, '019363c8-1234-7000-8000-00000000aaaa']);
    expect(sums.get(b.id)).toEqual({ average: 4.3, count: 3 });
    expect(sums.size).toBe(1);
  });

  it('names the author by first word only', async () => {
    const b = await building();
    const h = await hunter('name');
    await db('profiles').where({ user_id: h.id }).update({ display_name: 'Amina Wanjiku Otieno' });
    await viewed(h, b.typeIds[0]!);
    await review(h, b.id);
    expect((await call('GET', `/buildings/${b.id}/reviews`, null)).body.data.items[0]).toMatchObject({ author: 'Amina', edited: false });
  });

  describe('eligibility', () => {
    it('explains each refusal in a fixed order and allows a qualifying viewing', async () => {
      const b = await building();
      const typeId = b.typeIds[0]!;
      const get = async (h: Account | null) => call('GET', `/buildings/${b.id}/reviews/eligibility`, h?.token ?? null);
      expect((await get(null)).status).toBe(401);

      const none = await hunter('none');
      expect((await get(none)).body.data).toMatchObject({ canReview: false, reason: 'NO_COMPLETED_VIEWING' });
      const young = await hunter('young', { old: false });
      await viewed(young, typeId);
      expect((await get(young)).body.data.reason).toBe('ACCOUNT_TOO_NEW');
      expect((await get(landlord)).body.data.reason).toBe('OWN_BUILDING');

      const future = await hunter('future');
      await db('viewing_requests').insert({ space_type_id: typeId, client_id: future.id, requested_for: new Date(Date.now() + 5 * HOUR), status: 'accepted', responded_by: landlord.id, responded_at: db.fn.now() });
      expect((await get(future)).body.data.reason).toBe('NO_COMPLETED_VIEWING');
      const requestedOnly = await hunter('requested');
      await viewed(requestedOnly, typeId, 5, 'requested');
      expect((await get(requestedOnly)).body.data.reason).toBe('NO_COMPLETED_VIEWING');
      const stale = await hunter('stale');
      await viewed(stale, typeId, 24 * 91);
      expect((await get(stale)).body.data.reason).toBe('NO_COMPLETED_VIEWING');

      const noShow = await hunter('noshow');
      const v = await viewed(noShow, typeId);
      const [session] = await db('viewing_sessions').insert({ building_id: b.id, created_by: landlord.id, starts_at: new Date(Date.now() - 6 * HOUR), ends_at: new Date(Date.now() - 4 * HOUR), slot_minutes: 20, capacity_per_slot: 1 }).returning('id');
      await db('viewing_requests').where({ id: v }).update({ session_id: session.id });
      await db('viewing_queue_entries').insert({ session_id: session.id, kind: 'booking', viewing_request_id: v, space_type_id: typeId, status: 'no_show', recorded_by: landlord.id, finished_at: db.fn.now() });
      expect((await get(noShow)).body.data.reason).toBe('NO_COMPLETED_VIEWING');

      const good = await hunter('good');
      await viewed(good, typeId);
      expect((await get(good)).body.data).toMatchObject({ canReview: true, reason: null });
    });
  });

  describe('writing', () => {
    it('creates (201), edits (200 with edited), withdraws (blank body), then posts again on the same row', async () => {
      const b = await building();
      const h = await hunter('write');
      expect((await review(h, b.id)).body.code).toBe('REVIEW_NOT_ELIGIBLE');
      expect((await call('PUT', `/buildings/${b.id}/reviews`, null, { rating: 3 })).status).toBe(401);
      await viewed(h, b.typeIds[0]!);
      expect((await review(h, b.id, { rating: 9 })).status).toBe(400);
      expect((await review(h, b.id, { rating: 3, body: 'short' })).status).toBe(400);
      const first = await review(h, b.id, { rating: 2, body: 'Water supply is unreliable here.' });
      expect(first.status).toBe(201);
      const second = await review(h, b.id, { rating: 3 });
      expect(second.status).toBe(200);
      expect(second.body.data).toMatchObject({ id: first.body.data.id, rating: 3, body: null });
      expect((await call('GET', `/buildings/${b.id}/reviews`, null)).body.data.items[0].edited).toBe(true);
      expect((await call('DELETE', `/buildings/${b.id}/reviews/mine`, h.token)).status).toBe(200);
      expect((await call('DELETE', `/buildings/${b.id}/reviews/mine`, h.token)).status).toBe(404);
      expect(await db('building_reviews').where({ id: first.body.data.id }).first()).toMatchObject({ status: 'withdrawn', body: null });
      expect((await call('GET', `/buildings/${b.id}/reviews`, null)).body.data.summary.count).toBe(0);
      const again = await review(h, b.id, { rating: 5, body: 'Back again, much better this time.' });
      expect(again.status).toBe(200);
      expect(again.body.data).toMatchObject({ id: first.body.data.id, status: 'published', rating: 5 });
      expect(await db('building_reviews').where({ building_id: b.id, author_id: h.id })).toHaveLength(1);
    });

    it('refuses the maintainer and allows at most three saves a day', async () => {
      const b = await building();
      const own = await review(landlord, b.id);
      expect(own.status).toBe(403);
      expect(own.body.code).toBe('OWN_BUILDING');
      const h = await hunter('rate');
      await viewed(h, b.typeIds[0]!);
      for (const rating of [1, 2, 3]) expect((await review(h, b.id, { rating })).status).toBeLessThan(300);
      const fourth = await review(h, b.id, { rating: 4 });
      expect(fourth.status).toBe(429);
      expect(fourth.body.code).toBe('REVIEW_RATE_LIMIT');
    });
  });

  describe('reports and moderation', () => {
    it('reports once per person, never your own, and the Admin queue shows the review; hiding settles the reports and tells the author', async () => {
      const b = await building();
      const author = await hunter('author');
      await viewed(author, b.typeIds[0]!);
      const id = (await review(author, b.id)).body.data.id as string;

      const reporter = await hunter('reporter');
      expect((await call('POST', `/reviews/${id}/reports`, null, { reason: 'fake' })).status).toBe(401);
      expect((await call('POST', `/reviews/${id}/reports`, reporter.token, { reason: 'unavailable' })).status).toBe(400);
      expect((await call('POST', `/reviews/${id}/reports`, author.token, { reason: 'fake' })).body.code).toBe('OWN_REVIEW');
      const r1 = await call('POST', `/reviews/${id}/reports`, reporter.token, { reason: 'abusive', comment: 'Insults the caretaker' });
      expect(r1.status).toBe(201);
      const r2 = await call('POST', `/reviews/${id}/reports`, reporter.token, { reason: 'fake' });
      expect(r2.status).toBe(200);
      expect(r2.body.data).toMatchObject({ duplicate: true, id: r1.body.data.id });
      expect((await call('POST', `/reviews/${id}/reports`, landlord.token, { reason: 'personal_info' })).status).toBe(201); // the lister may report too
      expect((await call('POST', `/reviews/019363c8-1234-7000-8000-00000000bbbb/reports`, reporter.token, { reason: 'fake' })).body.code).toBe('REVIEW_NOT_FOUND');

      expect((await call('GET', '/admin/reviews', reporter.token)).status).toBe(403);
      const list = await call('GET', '/admin/reviews?reported=true', admin.token);
      expect(list.body.data.items.find((i: Body) => i.id === id)).toMatchObject({ openReports: 2, status: 'published' });
      expect(list.body.data.items[0].openReports).toBeGreaterThan(0);
      const queue = await call('GET', '/admin/reports', admin.token);
      expect(queue.body.data.items.find((i: Body) => i.id === r1.body.data.id).target).toMatchObject({ type: 'review', review: { id, rating: 4 } });

      expect((await call('POST', `/admin/reviews/${id}/hide`, reporter.token, { reason: 'x' })).status).toBe(403);
      expect((await call('POST', `/admin/reviews/${id}/hide`, admin.token, {})).body.code).toBe('REASON_REQUIRED');
      expect((await call('POST', `/admin/reviews/${id}/restore`, admin.token, { reason: 'x' })).body.code).toBe('REVIEW_STATE');
      const hide = await call('POST', `/admin/reviews/${id}/hide`, admin.token, { reason: 'Insults a named person' });
      expect(hide.status).toBe(200);
      expect((await call('POST', `/admin/reviews/${id}/hide`, admin.token, { reason: 'again' })).body.code).toBe('REVIEW_STATE');
      expect(await db('reports').where({ review_id: id }).select('status')).toEqual([{ status: 'actioned' }, { status: 'actioned' }]);
      expect((await call('GET', `/buildings/${b.id}/reviews`, null)).body.data.items).toEqual([]);
      expect(await db('audit_log').where({ object_id: id, action: 'review.hide' })).toHaveLength(1);
      const note = await db('notifications').where({ user_id: author.id, event_code: 'N-51' });
      expect(note).toHaveLength(1);
      expect(note[0].payload).toMatchObject({ kind: 'hidden', reason: 'Insults a named person' });

      // hidden: the author can neither edit nor withdraw, and eligibility says so
      const edit = await review(author, b.id, { rating: 1 });
      expect(edit.status).toBe(409);
      expect(edit.body.code).toBe('REVIEW_HIDDEN');
      expect((await call('GET', `/buildings/${b.id}/reviews/eligibility`, author.token)).body.data.reason).toBe('REVIEW_HIDDEN');
      expect((await call('DELETE', `/buildings/${b.id}/reviews/mine`, author.token)).status).toBe(404);
      expect((await call('POST', `/reviews/${id}/reports`, reporter.token, { reason: 'fake' })).status).toBe(404);

      const restore = await call('POST', `/admin/reviews/${id}/restore`, admin.token, { reason: 'Checked, it is fine' });
      expect(restore.body.data.status).toBe('published');
      expect((await call('GET', `/buildings/${b.id}/reviews`, null)).body.data.items).toHaveLength(1);
      expect((await db('notifications').where({ user_id: author.id, event_code: 'N-51' })).length).toBe(2);
    });

    it('lists reviews with open reports first, in keyset pages', async () => {
      const b = await building();
      const ids: string[] = [];
      for (const i of [0, 1, 2]) {
        const h = await hunter(`adm${i}`);
        await viewed(h, b.typeIds[0]!);
        ids.push((await review(h, b.id)).body.data.id);
      }
      const reporter = await hunter('admrep');
      await call('POST', `/reviews/${ids[0]}/reports`, reporter.token, { reason: 'fake' }); // the oldest is reported
      const page1 = await call('GET', '/admin/reviews?limit=2', admin.token);
      expect(page1.body.data.items[0].id).toBe(ids[0]);
      const seen = [...page1.body.data.items.map((i: Body) => i.id)];
      let cursor = page1.body.data.nextCursor as string | null;
      while (cursor) {
        const page = await call('GET', `/admin/reviews?limit=2&cursor=${cursor}`, admin.token);
        seen.push(...page.body.data.items.map((i: Body) => i.id));
        cursor = page.body.data.nextCursor;
      }
      expect(new Set(seen).size).toBe(seen.length);
      expect(ids.every((i) => seen.includes(i))).toBe(true);
      expect((await call('GET', '/admin/reviews?status=nope', admin.token)).status).toBe(400);
    });
  });

  it('privacy hook exports a person\'s reviews and keeps them after erasure', async () => {
    const { engagementPrivacyHook } = await import('../alerts/privacy.js');
    const b = await building();
    const h = await hunter('priv');
    await viewed(h, b.typeIds[0]!);
    await review(h, b.id);
    await db.transaction(async (trx) => {
      const out = (await engagementPrivacyHook.exportSection!(trx, h.id)) as Body;
      expect(out.reviews).toHaveLength(1);
      expect(out.bookedViewings).toEqual([]);
      await engagementPrivacyHook.erase!(trx, { userId: h.id, actorUserId: admin.id });
    });
    expect((await call('GET', `/buildings/${b.id}/reviews`, null)).body.data.items).toHaveLength(1);
  });
});
