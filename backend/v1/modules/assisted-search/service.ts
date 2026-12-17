import db from '../../db/knex.js';
import { withTx } from '../../db/tx.js';
import { badRequest, conflict, notFound } from '../../lib/http-error.js';
import { keysetPage, keysetWhere } from '../../lib/keyset.js';
import { EVENT_ASSISTED_ADMIN, EVENT_ASSISTED_AGENT, EVENT_ASSISTED_OUTCOME } from '../../lib/notify.js';
import type { AuthContext } from '../../middlewares/auth.js';
import { getPaymentsPort } from '../payments/port.js';
import { intakeCapacity } from './capacity.js';
import { recordSearchRefund } from './refunds.js';
import type { ListSearchesQuery, RequirementsInput } from './schemas.js';
import {
  agreementOf, clearLandlordContacts, lockSearch, notFoundSearch, notifyAdmins, notifyUsers, stateChanged, transition,
  type AgreementRow, type SearchRow,
} from './shared.js';
import { FULL_REFUND_CANCEL_STATUSES } from './state.js';
import { agreementDto, candidatesOf, chargeStatusOf, searchCore, searchRows, viewingsOf } from './views.js';

/** Hunter side of assisted search (design 02 section 4). Not-yours rows answer 404, like viewings. */

export interface TermsRow {
  id: string;
  version: string;
  price_kes: number;
  refund_kes: number;
  max_viewings: number;
  window_days: number;
  body_en: string;
  body_sw: string;
  effective_at: Date;
}

export const termsDto = (t: TermsRow) => ({
  id: t.id, version: t.version, priceKes: t.price_kes, refundKes: t.refund_kes, retainedKes: t.price_kes - t.refund_kes,
  maxViewings: t.max_viewings, windowDays: t.window_days, bodyEn: t.body_en, bodySw: t.body_sw, effectiveAt: t.effective_at.toISOString(),
});

/** The newest version whose effective time has come. */
export async function currentTerms(conn: typeof db | import('knex').Knex.Transaction = db): Promise<TermsRow> {
  const row = (await conn('assisted_search_terms').where('effective_at', '<=', conn.fn.now()).orderBy('effective_at', 'desc').orderBy('created_at', 'desc').first()) as TermsRow | undefined;
  if (!row) throw notFound('No assisted search terms are published.', { code: 'TERMS_NOT_FOUND' });
  return row;
}

export const getTerms = async () => termsDto(await currentTerms());

const isUnique = (err: unknown, constraint: string): boolean =>
  (err as { code?: string; constraint?: string })?.code === '23505' && (err as { constraint?: string }).constraint === constraint;

async function assertReferences(areaId?: string, spaceCategoryId?: string): Promise<void> {
  if (areaId && !(await db('areas').where({ id: areaId, is_active: true }).first('id'))) {
    throw badRequest('Unknown area.', { code: 'AREA_NOT_FOUND' });
  }
  if (spaceCategoryId && !(await db('space_categories').where({ id: spaceCategoryId, is_active: true }).first('id'))) {
    throw badRequest('Unknown unit type.', { code: 'SPACE_CATEGORY_NOT_FOUND' });
  }
}

const cols = (i: Partial<RequirementsInput>) => ({
  ...(i.areaId !== undefined ? { area_id: i.areaId } : {}),
  ...(i.budgetKes !== undefined ? { budget_kes: i.budgetKes } : {}),
  ...(i.spaceCategoryId !== undefined ? { space_category_id: i.spaceCategoryId } : {}),
  ...(i.moveInDate !== undefined ? { move_in_date: i.moveInDate } : {}),
  ...(i.notes !== undefined ? { notes: i.notes } : {}),
});

export async function createSearch(auth: AuthContext, input: RequirementsInput) {
  await assertReferences(input.areaId, input.spaceCategoryId);
  const open = await db('assisted_searches').where({ client_id: auth.user.id }).whereNotIn('status', ['completed', 'refunded', 'cancelled']).first('id');
  if (open) throw conflict('You already have an assisted search in progress.', { code: 'ASSISTED_OPEN_SEARCH_EXISTS', data: { searchId: open.id } });
  try {
    const [row] = (await db('assisted_searches').insert({ client_id: auth.user.id, ...cols(input) }).returning('id')) as Array<{ id: string }>;
    return getSearch(auth, row!.id);
  } catch (err) {
    if (isUnique(err, 'ux_as_one_open_per_client')) throw conflict('You already have an assisted search in progress.', { code: 'ASSISTED_OPEN_SEARCH_EXISTS' });
    throw err;
  }
}

export async function updateSearch(auth: AuthContext, id: string, patch: Partial<RequirementsInput>) {
  await assertReferences(patch.areaId, patch.spaceCategoryId);
  await withTx(async (trx) => {
    const row = await lockSearch(trx, id);
    if (row.client_id !== auth.user.id) throw notFoundSearch();
    if (row.status !== 'draft') throw conflict('Requirements cannot change after you accept the terms. Cancel and start again.', { code: 'ASSISTED_NOT_EDITABLE' });
    await trx('assisted_searches').where({ id }).update(cols(patch));
  });
  return getSearch(auth, id);
}

/** The whole page the hunter polls. */
export async function getSearch(auth: AuthContext, id: string) {
  const [r] = await searchRows(db, 's.id = ? AND s.client_id = ?', [id, auth.user.id]);
  if (!r) throw notFoundSearch();
  return {
    ...searchCore(r, 'hunter'),
    agreement: await agreementDto(db, id),
    chargeStatus: await chargeStatusOf(db, id, r.status as string),
    candidates: await candidatesOf(db, id, 'hunter'),
    viewings: await viewingsOf(db, id),
  };
}

export async function listMine(auth: AuthContext, { limit, cursor, status }: ListSearchesQuery) {
  const where = keysetWhere('s.created_at', 's.id', cursor);
  const rows = await searchRows(
    db,
    `s.client_id = ? ${status ? 'AND s.status = ?' : ''} ${where ? `AND ${where[0]}` : ''}`,
    [auth.user.id, ...(status ? [status] : []), ...(where ? where[1] : []), limit + 1],
    'ORDER BY s.created_at DESC, s.id DESC LIMIT ?',
  );
  const page = keysetPage(rows.map((r) => ({ ...r, id: r.id as string, cursor_t: (r.created_at as Date).toISOString() })), limit);
  return { items: page.items.map((r) => searchCore(r, 'hunter')), nextCursor: page.nextCursor };
}

/**
 * Accepting the terms and paying. One transaction holds the search row lock across the charge request, so a very fast
 * callback waits for the commit and then finds the charge row (design D2). It is NOT `withTx`: that helper reruns the
 * function after a deadlock, which would ask M-Pesa for a second payment.
 */
export async function acceptAndPay(auth: AuthContext, id: string, input: { termsId: string; msisdn: string }) {
  const own = (await db('assisted_searches').where({ id, client_id: auth.user.id }).first('id', 'status')) as { id: string; status: string } | undefined;
  if (!own) throw notFoundSearch();
  if (own.status !== 'draft' && own.status !== 'awaiting_payment') throw stateChanged();

  const capacity = await intakeCapacity(db);
  if (!capacity.hasRoom) {
    throw conflict('All our agents are busy right now. Please try again soon; you have not been charged.', { code: 'ASSISTED_AT_CAPACITY' });
  }

  const result = await db.transaction(async (trx) => {
    const search = await lockSearch(trx, id);
    if (search.status !== 'draft' && search.status !== 'awaiting_payment') throw stateChanged();

    let agreement: AgreementRow | null = await agreementOf(trx, id);
    if (search.status === 'draft') {
      const terms = await currentTerms(trx);
      if (terms.id !== input.termsId) throw conflict('The terms changed. Read the new terms and accept again.', { code: 'TERMS_OUTDATED', data: termsDto(terms) });
      const [area, profile] = await Promise.all([
        trx('areas').where({ id: search.area_id }).first('name'),
        trx('profiles').where({ user_id: auth.user.id }).first('language'),
      ]);
      const [created] = (await trx('assisted_search_agreements')
        .insert({
          search_id: id, terms_id: terms.id, client_id: search.client_id, lang: profile?.language ?? 'en', area_id: search.area_id,
          area_name: area.name, budget_kes: search.budget_kes, space_category_id: search.space_category_id,
          move_in_date: search.move_in_date, notes: search.notes, price_kes: terms.price_kes, refund_kes: terms.refund_kes,
          retained_kes: terms.price_kes - terms.refund_kes, max_viewings: terms.max_viewings, window_days: terms.window_days,
        })
        .returning('*')) as AgreementRow[];
      agreement = created!;
      await transition(trx, id, ['draft'], 'awaiting_payment');
    } else if (!agreement || agreement.terms_id !== input.termsId) {
      throw conflict('The terms you accepted do not match this search.', { code: 'TERMS_OUTDATED' });
    }

    // A retry is allowed only when every earlier charge is over.
    const earlier = (await trx('assisted_search_charges').where({ search_id: id }).select('charge_id')) as Array<{ charge_id: string }>;
    const port = getPaymentsPort();
    for (const { charge_id } of earlier) {
      if ((await port.getCharge(charge_id))?.status === 'pending') {
        throw conflict('A payment prompt is already on your phone. Confirm it, or wait for it to expire.', { code: 'PAYMENT_IN_PROGRESS' });
      }
    }
    const { chargeId } = await port.createCharge({
      userId: auth.user.id, purpose: 'assisted_search', amountKes: agreement.price_kes, msisdn: input.msisdn, referenceId: id,
    });
    await trx('assisted_search_charges').insert({ charge_id: chargeId, search_id: id });
    return chargeId;
  });
  return { status: 'awaiting_payment' as const, chargeId: result, chargeStatus: 'pending' as const };
}

/** Before an agent starts the hunter gets everything back; once work started it is Admin's call (409 `CANCEL_NOT_ALLOWED`). */
export async function cancelSearch(auth: AuthContext, id: string, reason: string) {
  await withTx(async (trx) => {
    const search = await lockSearch(trx, id);
    if (search.client_id !== auth.user.id) throw notFoundSearch();
    if (search.status !== 'draft' && search.status !== 'awaiting_payment' && !FULL_REFUND_CANCEL_STATUSES.includes(search.status)) {
      throw conflict('The agent has started, so only an Admin can cancel this search.', { code: 'CANCEL_NOT_ALLOWED' });
    }
    if (search.status === 'awaiting_payment') {
      for (const { charge_id } of (await trx('assisted_search_charges').where({ search_id: id }).select('charge_id')) as Array<{ charge_id: string }>) {
        if ((await getPaymentsPort().getCharge(charge_id))?.status === 'pending') {
          throw conflict('A payment is still being confirmed. Wait for it to finish, then cancel.', { code: 'PAYMENT_IN_PROGRESS' });
        }
      }
    }
    const refund = FULL_REFUND_CANCEL_STATUSES.includes(search.status)
      ? await recordSearchRefund(trx, search, (await agreementOf(trx, id))!.price_kes, 'Cancelled by the hunter before the agent started', auth.user.id)
      : {};
    await transition(trx, id, [search.status], 'cancelled', { cancel_reason: reason, cancelled_by: auth.user.id, closed_at: trx.fn.now(), ...refund });
    await clearLandlordContacts(trx, id);
    if (search.agent_id) await notifyUsers(trx, [search.agent_id], EVENT_ASSISTED_AGENT, 'search_cancelled', { searchId: id });
    if (search.status === 'paid' || search.status === 'assigned') {
      await notifyUsers(trx, [search.client_id], EVENT_ASSISTED_OUTCOME, 'cancelled', { searchId: id, refundKes: 'refund_kes' in refund ? refund.refund_kes : null });
    }
  });
  return getSearch(auth, id);
}

export async function cancelViewing(auth: AuthContext, id: string, viewingId: string) {
  await withTx(async (trx) => {
    const search = await lockSearch(trx, id);
    if (search.client_id !== auth.user.id) throw notFoundSearch();
    const updated = await trx('assisted_search_viewings').where({ id: viewingId, search_id: id, status: 'scheduled' }).update({ status: 'cancelled_by_hunter' }).returning('id');
    if (updated.length === 0) {
      if (!(await trx('assisted_search_viewings').where({ id: viewingId, search_id: id }).first('id'))) throw notFound('Viewing not found.', { code: 'VIEWING_NOT_FOUND' });
      throw conflict('This viewing can no longer be cancelled.', { code: 'VIEWING_NOT_CANCELLABLE' });
    }
    if (search.agent_id) await notifyUsers(trx, [search.agent_id], EVENT_ASSISTED_AGENT, 'viewing_cancelled', { searchId: id, viewingId });
  });
  return getSearch(auth, id);
}

/** Within `assisted_dispute_days` of a completed search the hunter can dispute it; Admin may then refund (agent pay stays). */
export async function disputeSearch(auth: AuthContext, id: string, reason: string) {
  await withTx(async (trx) => {
    const search = await lockSearch(trx, id);
    if (search.client_id !== auth.user.id) throw notFoundSearch();
    if (search.status !== 'completed') throw conflict('Only a completed search can be disputed.', { code: 'DISPUTE_WINDOW_CLOSED' });
    if (search.disputed_at) throw conflict('You already disputed this search.', { code: 'ALREADY_DISPUTED' });
    const days = ((await trx('settings').where({ key: 'assisted_dispute_days' }).first('value')) as { value: number }).value;
    if (Date.now() > (search.closed_at ?? search.outcome_at ?? search.updated_at).getTime() + days * 86_400_000) {
      throw conflict(`The ${days}-day window to dispute this search has closed.`, { code: 'DISPUTE_WINDOW_CLOSED' });
    }
    await trx('assisted_searches').where({ id }).update({ disputed_at: trx.fn.now(), dispute_reason: reason });
    await notifyAdmins(trx, EVENT_ASSISTED_ADMIN, 'dispute', { searchId: id, reason });
  });
  return getSearch(auth, id);
}
