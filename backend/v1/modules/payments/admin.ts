import db from '../../db/knex.js';
import { notFound } from '../../lib/http-error.js';
import { keysetPage, keysetWhere } from '../../lib/keyset.js';
import { syncCharge, toChargeView, type ChargeRecord } from './service.js';
import type { AdminChargesQuery, SummaryQuery } from './schemas.js';

export async function listCharges(q: AdminChargesQuery) {
  const query = db('payment_charges as c')
    .join('profiles as p', 'p.user_id', 'c.user_id')
    .orderBy('c.created_at', 'desc')
    .orderBy('c.id', 'desc')
    .limit(q.limit + 1)
    .select('c.*', 'p.display_name', db.raw('c.created_at::text AS cursor_t'));
  if (q.status) query.where('c.status', q.status);
  if (q.purpose) query.where('c.purpose', q.purpose);
  if (q.userId) query.where('c.user_id', q.userId);
  if (q.from) query.where('c.created_at', '>=', q.from);
  if (q.to) query.where('c.created_at', '<', q.to);
  const where = keysetWhere('c.created_at', 'c.id', q.cursor);
  if (where) query.whereRaw(where[0], where[1]);
  const page = keysetPage((await query) as Array<ChargeRecord & { display_name: string; cursor_t: string }>, q.limit);
  return {
    nextCursor: page.nextCursor,
    items: page.items.map((c) => ({ ...toChargeView(c), userId: c.user_id, displayName: c.display_name, referenceId: c.reference_id, provider: c.provider, msisdn: c.msisdn, checkoutRequestId: c.checkout_request_id })),
  };
}

export async function getChargeDetail(chargeId: string) {
  const charge = (await db('payment_charges').where({ id: chargeId }).first()) as ChargeRecord | undefined;
  if (!charge) throw notFound('Payment not found.', { code: 'CHARGE_NOT_FOUND' });
  const [events, refunds, pass] = await Promise.all([
    db('payment_events').where({ charge_id: chargeId }).orderBy('created_at').orderBy('id').select('id', 'kind', 'outcome', 'result_code', 'payload', 'source_ip', 'created_at'),
    db('payment_refunds').where({ charge_id: chargeId }).orderBy('created_at').select('id', 'amount_kes', 'reason', 'status', 'payout_reference', 'requested_by', 'paid_out_by', 'paid_out_at', 'created_at'),
    db('passes').where({ charge_id: chargeId }).first('id', 'starts_at', 'expires_at', 'revoked_at', 'revoked_reason'),
  ]);
  return {
    charge: { ...toChargeView(charge), userId: charge.user_id, referenceId: charge.reference_id, provider: charge.provider, msisdn: charge.msisdn, checkoutRequestId: charge.checkout_request_id, failureDesc: charge.failure_desc, queryCount: charge.query_count, lastQueriedAt: charge.last_queried_at, callbackAt: charge.callback_at },
    events,
    refunds,
    pass: pass ?? null,
  };
}

/** A forced status query (ignores the lazy-query throttle). */
export async function requeryCharge(chargeId: string) {
  if (!(await db('payment_charges').where({ id: chargeId }).first('id'))) throw notFound('Payment not found.', { code: 'CHARGE_NOT_FOUND' });
  const after = await syncCharge(chargeId, 'query');
  return toChargeView(after!);
}

/** From the ledger view: money in, money refunded (recorded), net, per purpose. */
export async function paymentsSummary(q: SummaryQuery) {
  const query = db('v_payment_ledger').select('purpose', 'kind').count({ n: '*' }).sum({ total: 'amount_kes' }).groupBy('purpose', 'kind');
  if (q.from) query.where('occurred_at', '>=', q.from);
  if (q.to) query.where('occurred_at', '<', q.to);
  const rows = (await query) as Array<{ purpose: string; kind: 'charge' | 'refund'; n: string; total: string }>;
  const byPurpose = new Map<string, { purpose: string; charges: { count: number; totalKes: number }; refunds: { count: number; totalKes: number }; netKes: number }>();
  for (const r of rows) {
    const e = byPurpose.get(r.purpose) ?? { purpose: r.purpose, charges: { count: 0, totalKes: 0 }, refunds: { count: 0, totalKes: 0 }, netKes: 0 };
    const total = Number(r.total);
    if (r.kind === 'charge') e.charges = { count: Number(r.n), totalKes: total };
    else e.refunds = { count: Number(r.n), totalKes: -total };
    e.netKes += total;
    byPurpose.set(r.purpose, e);
  }
  const items = [...byPurpose.values()].sort((a, b) => a.purpose.localeCompare(b.purpose));
  return { items, netKes: items.reduce((s, i) => s + i.netKes, 0) };
}
