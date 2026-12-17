import type { Knex } from 'knex';
import db from '../../db/knex.js';
import { withTx } from '../../db/tx.js';
import { writeAudit } from '../../lib/audit.js';
import { isMaintainerOf } from '../../lib/engagement.js';
import { conflict, forbidden, HttpError, notFound } from '../../lib/http-error.js';
import { keysetPage, keysetWhere, type KeysetCursor } from '../../lib/keyset.js';
import { EVENT_REVIEW_NOTICE, notifyEach } from '../../lib/notify.js';
import type { AuthContext } from '../../middlewares/auth.js';
import {
  encodeAdminCursor,
  MAX_REVIEW_WRITES_PER_DAY,
  MIN_ACCOUNT_AGE_HOURS,
  REVIEW_WINDOW_DAYS,
  type AdminReviewsQuery,
  type ReviewReportInput,
  type ReviewStatus,
  type SaveReviewInput,
} from './schemas.js';
import { ratingDistribution, type RatingDistribution } from './summary.js';

type Conn = Knex | Knex.Transaction;

const firstWord = (name: string | null): string => (name ?? '').trim().split(/\s+/)[0] || 'Anonymous';

async function publishedBuilding(conn: Conn, buildingId: string): Promise<{ id: string; name: string }> {
  const b = (await conn('buildings').where({ id: buildingId }).first('id', 'name', 'status')) as { id: string; name: string; status: string } | undefined;
  if (!b || b.status !== 'published') throw notFound('Building not found.', { code: 'BUILDING_NOT_FOUND' });
  return b;
}

export interface ReviewItem {
  id: string;
  rating: number;
  body: string | null;
  /** First word of the display name; an erased account is already "Deleted user". */
  author: string;
  edited: boolean;
  createdAt: Date;
}

export async function listReviews(buildingId: string, query: { limit: number; cursor: KeysetCursor | null }): Promise<{ summary: RatingDistribution; items: ReviewItem[]; nextCursor: string | null }> {
  await publishedBuilding(db, buildingId);
  const q = db('building_reviews as r')
    .join('profiles as p', 'p.user_id', 'r.author_id')
    .where({ 'r.building_id': buildingId, 'r.status': 'published' })
    .orderBy([{ column: 'r.created_at', order: 'desc' }, { column: 'r.id', order: 'desc' }])
    .limit(query.limit + 1)
    .select('r.id', 'r.rating', 'r.body', 'p.display_name', 'r.edited_at', 'r.created_at', db.raw('r.created_at::text AS cursor_t'));
  const where = keysetWhere('r.created_at', 'r.id', query.cursor);
  if (where) q.whereRaw(where[0], where[1]);
  const rows = (await q) as Array<{ id: string; rating: number; body: string | null; display_name: string | null; edited_at: Date | null; created_at: Date; cursor_t: string }>;
  const page = keysetPage(rows, query.limit);
  return {
    summary: await ratingDistribution(buildingId),
    items: page.items.map((r) => ({ id: r.id, rating: r.rating, body: r.body, author: firstWord(r.display_name), edited: r.edited_at !== null, createdAt: r.created_at })),
    nextCursor: page.nextCursor,
  };
}

export type EligibilityReason = 'NO_COMPLETED_VIEWING' | 'OWN_BUILDING' | 'ACCOUNT_TOO_NEW' | 'REVIEW_HIDDEN';

interface Eligibility {
  reason: EligibilityReason | null;
  viewingRequestId: string | null;
  existing: { id: string; status: ReviewStatus } | null;
}

/** The viewing that qualifies: accepted, its agreed time passed within 90 days, and the person did not no-show. */
async function qualifyingViewing(conn: Conn, userId: string, buildingId: string): Promise<string | null> {
  const row = (await conn('viewing_requests as v')
    .join('space_types as st', 'st.id', 'v.space_type_id')
    .leftJoin('viewing_queue_entries as e', 'e.viewing_request_id', 'v.id')
    .where({ 'v.client_id': userId, 'st.building_id': buildingId, 'v.status': 'accepted' })
    .whereRaw('COALESCE(v.counter_for, v.requested_for) < now()')
    .whereRaw(`COALESCE(v.counter_for, v.requested_for) > now() - make_interval(days => ${REVIEW_WINDOW_DAYS})`)
    .where((w) => w.whereNull('e.id').orWhereNot('e.status', 'no_show'))
    .orderByRaw('COALESCE(v.counter_for, v.requested_for) DESC')
    .first('v.id')) as { id: string } | undefined;
  return row?.id ?? null;
}

async function eligibility(conn: Conn, auth: AuthContext, buildingId: string): Promise<Eligibility> {
  const existing = (await conn('building_reviews').where({ building_id: buildingId, author_id: auth.user.id }).first('id', 'status')) as Eligibility['existing'] | undefined;
  const base = { viewingRequestId: null, existing: existing ?? null };
  if (await isMaintainerOf(conn, buildingId, auth.user.id)) return { ...base, reason: 'OWN_BUILDING' };
  if (existing?.status === 'hidden') return { ...base, reason: 'REVIEW_HIDDEN' };
  if (Date.now() - auth.profile.createdAt.getTime() < MIN_ACCOUNT_AGE_HOURS * 3_600_000) return { ...base, reason: 'ACCOUNT_TOO_NEW' };
  const viewing = await qualifyingViewing(conn, auth.user.id, buildingId);
  if (!viewing) return { ...base, reason: 'NO_COMPLETED_VIEWING' };
  return { ...base, viewingRequestId: viewing, reason: null };
}

export async function getEligibility(auth: AuthContext, buildingId: string): Promise<{ canReview: boolean; reason: EligibilityReason | null; reviewId: string | null }> {
  await publishedBuilding(db, buildingId);
  const e = await eligibility(db, auth, buildingId);
  return { canReview: e.reason === null, reason: e.reason, reviewId: e.existing && e.existing.status !== 'withdrawn' ? e.existing.id : null };
}

const tooMany = () => new HttpError(429, `You can save at most ${MAX_REVIEW_WRITES_PER_DAY} reviews a day. Try again tomorrow.`, { code: 'REVIEW_RATE_LIMIT' });

export async function saveReview(auth: AuthContext, buildingId: string, input: SaveReviewInput): Promise<{ review: { id: string; rating: number; body: string | null; status: ReviewStatus }; created: boolean }> {
  return withTx(async (trx) => {
    await publishedBuilding(trx, buildingId);
    // Serialise one person's writes so the daily count and the upsert cannot race.
    await trx.raw('SELECT pg_advisory_xact_lock(hashtext(?))', [`review:${auth.user.id}`]);
    const e = await eligibility(trx, auth, buildingId);
    if (e.reason === 'OWN_BUILDING') throw forbidden('You maintain this building, so you cannot review it.', { code: 'OWN_BUILDING' });
    if (e.reason === 'REVIEW_HIDDEN') throw conflict('This review was hidden by a moderator and cannot be edited.', { code: 'REVIEW_HIDDEN' });
    // An author already publishing keeps editing even when the 90 days have passed; a new or re-posted review needs a recent viewing.
    const editing = e.existing?.status === 'published';
    if (e.reason !== null && !(editing && (e.reason === 'NO_COMPLETED_VIEWING'))) {
      throw forbidden('Only people who viewed a space in this building recently can review it.', { code: 'REVIEW_NOT_ELIGIBLE', data: { reason: e.reason } });
    }
    const writes = (await trx('audit_log')
      .where({ actor_user_id: auth.user.id, action: 'review.save' })
      .whereRaw("created_at > now() - interval '24 hours'")
      .count({ n: 'id' })
      .first()) as { n: string | number };
    if (Number(writes.n) >= MAX_REVIEW_WRITES_PER_DAY) throw tooMany();

    let row: { id: string; rating: number; body: string | null; status: ReviewStatus };
    let created = false;
    if (!e.existing) {
      [row] = (await trx('building_reviews')
        .insert({ building_id: buildingId, author_id: auth.user.id, viewing_request_id: e.viewingRequestId, rating: input.rating, body: input.body })
        .returning(['id', 'rating', 'body', 'status'])) as [typeof row];
      created = true;
    } else {
      const reposting = e.existing.status === 'withdrawn';
      [row] = (await trx('building_reviews')
        .where({ id: e.existing.id })
        .update({
          rating: input.rating,
          body: input.body,
          status: 'published',
          edited_at: trx.fn.now(),
          ...(reposting && e.viewingRequestId ? { viewing_request_id: e.viewingRequestId } : {}),
        })
        .returning(['id', 'rating', 'body', 'status'])) as [typeof row];
    }
    await writeAudit(trx, { actorUserId: auth.user.id, actorType: 'user', action: 'review.save', objectType: 'building_review', objectId: row.id, buildingId, changes: { rating: input.rating, created } });
    return { review: row, created };
  });
}

/** Withdraw keeps the row and blanks the text; the author may post again later (same row). */
export async function withdrawReview(auth: AuthContext, buildingId: string): Promise<{ id: string; status: 'withdrawn' }> {
  return withTx(async (trx) => {
    const row = (await trx('building_reviews')
      .where({ building_id: buildingId, author_id: auth.user.id, status: 'published' })
      .update({ status: 'withdrawn', body: null })
      .returning('id')) as Array<{ id: string }>;
    if (row.length === 0) throw notFound('You have no published review of this building.', { code: 'REVIEW_NOT_FOUND' });
    await writeAudit(trx, { actorUserId: auth.user.id, actorType: 'user', action: 'review.withdraw', objectType: 'building_review', objectId: row[0]!.id, buildingId });
    return { id: row[0]!.id, status: 'withdrawn' };
  });
}

/** Any signed-in user, the lister included, may report a review they did not write (queue: /admin/reports). */
export async function reportReview(auth: AuthContext, reviewId: string, input: ReviewReportInput): Promise<{ id: string; status: string; reason: string; duplicate: boolean }> {
  return withTx(async (trx) => {
    const review = (await trx('building_reviews as r')
      .join('buildings as b', 'b.id', 'r.building_id')
      .where('r.id', reviewId)
      .first('r.id', 'r.author_id', 'r.status', 'b.status as building_status')) as { id: string; author_id: string; status: string; building_status: string } | undefined;
    if (!review || review.status !== 'published' || review.building_status !== 'published') throw notFound('Review not found.', { code: 'REVIEW_NOT_FOUND' });
    if (review.author_id === auth.user.id) throw forbidden('You cannot report your own review.', { code: 'OWN_REVIEW' });
    const inserted = (await trx.raw(
      `INSERT INTO reports (review_id, client_id, reason, comment) VALUES (?, ?, ?, ?)
       ON CONFLICT (client_id, review_id) WHERE status = 'open' AND review_id IS NOT NULL DO NOTHING
       RETURNING id, status, reason`,
      [reviewId, auth.user.id, input.reason, input.comment],
    )) as { rows: Array<{ id: string; status: string; reason: string }> };
    if (inserted.rows[0]) return { ...inserted.rows[0], duplicate: false };
    const existing = (await trx('reports').where({ client_id: auth.user.id, review_id: reviewId, status: 'open' }).first('id', 'status', 'reason')) as { id: string; status: string; reason: string } | undefined;
    if (!existing) throw conflict('Your earlier report was just resolved. Please send it again.', { code: 'REPORT_RACE' });
    return { ...existing, duplicate: true };
  });
}

export interface AdminReviewItem {
  id: string;
  building: { id: string; name: string };
  author: { id: string; displayName: string };
  rating: number;
  body: string | null;
  status: ReviewStatus;
  hiddenReason: string | null;
  openReports: number;
  createdAt: Date;
}

export async function listAdminReviews(auth: AuthContext, query: AdminReviewsQuery): Promise<{ items: AdminReviewItem[]; nextCursor: string | null }> {
  const open = 'EXISTS (SELECT 1 FROM reports rp WHERE rp.review_id = r.id AND rp.status = \'open\')';
  const q = db('building_reviews as r')
    .join('buildings as b', 'b.id', 'r.building_id')
    .join('profiles as p', 'p.user_id', 'r.author_id')
    .select(
      'r.id', 'r.rating', 'r.body', 'r.status', 'r.hidden_reason', 'r.created_at', 'b.id as building_id', 'b.name as building_name', 'r.author_id', 'p.display_name',
      db.raw(`(SELECT count(*)::int FROM reports rp WHERE rp.review_id = r.id AND rp.status = 'open') AS open_reports`),
      db.raw(`CASE WHEN ${open} THEN 1 ELSE 0 END AS open_flag`),
      db.raw('r.created_at::text AS cursor_t'),
    )
    .orderByRaw(`open_flag DESC, r.created_at DESC, r.id DESC`)
    .limit(query.limit + 1);
  if (query.status) q.where('r.status', query.status);
  if (query.reported) q.whereRaw(open);
  if (query.cursor) {
    q.whereRaw(
      `(CASE WHEN ${open} THEN 1 ELSE 0 END < ? OR (CASE WHEN ${open} THEN 1 ELSE 0 END = ? AND (r.created_at, r.id) < (?::timestamptz, ?::uuid)))`,
      [query.cursor.open, query.cursor.open, query.cursor.t, query.cursor.id],
    );
  }
  const rows = (await q) as Array<{ id: string; rating: number; body: string | null; status: ReviewStatus; hidden_reason: string | null; created_at: Date; building_id: string; building_name: string; author_id: string; display_name: string | null; open_reports: number; open_flag: number; cursor_t: string }>;
  const items = rows.slice(0, query.limit);
  const last = items[items.length - 1];
  // The review text and author are personal data: one pii.view row per page read, as in the reports queue.
  await writeAudit(db, { actorUserId: auth.user.id, actorType: 'staff', action: 'pii.view', objectType: 'building_review', changes: { fields: ['review.body', 'author'], count: items.length } });
  return {
    items: items.map((r) => ({
      id: r.id, building: { id: r.building_id, name: r.building_name }, author: { id: r.author_id, displayName: r.display_name ?? 'Deleted user' },
      rating: r.rating, body: r.body, status: r.status, hiddenReason: r.hidden_reason, openReports: r.open_reports, createdAt: r.created_at,
    })),
    nextCursor: rows.length > query.limit && last ? encodeAdminCursor({ open: rows[query.limit - 1]!.open_flag, t: last.cursor_t, id: last.id }) : null,
  };
}

/** Hide (published to hidden) or restore (hidden to published). Reason mandatory; audited; the author is told (N-51). */
export async function moderateReview(auth: AuthContext, reviewId: string, action: 'hide' | 'restore', reason: string): Promise<{ id: string; status: ReviewStatus }> {
  return withTx(async (trx) => {
    const r = (await trx('building_reviews as r').join('buildings as b', 'b.id', 'r.building_id').where('r.id', reviewId).forUpdate('r')
      .first('r.id', 'r.status', 'r.author_id', 'r.building_id', 'b.name as building_name')) as { id: string; status: ReviewStatus; author_id: string; building_id: string; building_name: string } | undefined;
    if (!r) throw notFound('Review not found.', { code: 'REVIEW_NOT_FOUND' });
    const from: ReviewStatus = action === 'hide' ? 'published' : 'hidden';
    if (r.status !== from) throw conflict(`This review is ${r.status}, so it cannot be ${action === 'hide' ? 'hidden' : 'restored'}.`, { code: 'REVIEW_STATE' });
    await trx('building_reviews').where({ id: r.id }).update(
      action === 'hide'
        ? { status: 'hidden', hidden_reason: reason, hidden_by: auth.user.id, hidden_at: trx.fn.now() }
        : { status: 'published', hidden_reason: null, hidden_by: null, hidden_at: null },
    );
    if (action === 'hide') {
      // The open reports on it are answered by the hide itself.
      await trx('reports').where({ review_id: r.id, status: 'open' }).update({ status: 'actioned', resolved_by: auth.user.id, resolved_at: trx.fn.now(), resolution_note: `Review hidden: ${reason}` });
    }
    await writeAudit(trx, { actorUserId: auth.user.id, actorType: 'staff', action: `review.${action}`, objectType: 'building_review', objectId: r.id, buildingId: r.building_id, changes: { reason } });
    await notifyEach(trx, [r.author_id], EVENT_REVIEW_NOTICE, { kind: action === 'hide' ? 'hidden' : 'restored', buildingName: r.building_name, ...(action === 'hide' ? { reason } : {}) });
    return { id: r.id, status: action === 'hide' ? 'hidden' : 'published' };
  });
}
