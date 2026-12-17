import type { Knex } from 'knex';
import { conflict, notFound } from '../../lib/http-error.js';
import { adminRecipients, notifyAdminsOnce, notifyEach } from '../../lib/notify.js';
import type { SearchStatus } from './state.js';

export type Conn = Knex | Knex.Transaction;

export interface SearchRow {
  id: string;
  client_id: string;
  status: SearchStatus;
  area_id: string;
  budget_kes: number;
  space_category_id: string;
  move_in_date: string | Date;
  notes: string | null;
  agent_id: string | null;
  paid_at: Date | null;
  assigned_at: Date | null;
  due_at: Date | null;
  started_at: Date | null;
  outcome: 'found' | 'nothing_found' | null;
  outcome_summary: string | null;
  outcome_at: Date | null;
  closed_at: Date | null;
  refund_kes: number | null;
  refund_id: string | null;
  refunded_at: Date | null;
  disputed_at: Date | null;
  dispute_reason: string | null;
  cancel_reason: string | null;
  cancelled_by: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface AgreementRow {
  id: string;
  search_id: string;
  terms_id: string;
  lang: 'en' | 'sw';
  area_name: string;
  price_kes: number;
  refund_kes: number;
  retained_kes: number;
  max_viewings: number;
  window_days: number;
  accepted_at: Date;
}

export const notFoundSearch = () => notFound('Assisted search not found.', { code: 'ASSISTED_NOT_FOUND' });
export const stateChanged = () => conflict('This search changed state. Reload it and try again.', { code: 'ASSISTED_STATE_CHANGED' });

/** Row lock first, as in the design's state machine: every transition that moves money starts here. */
export async function lockSearch(trx: Knex.Transaction, id: string): Promise<SearchRow> {
  const row = (await trx('assisted_searches').where({ id }).forUpdate().first()) as SearchRow | undefined;
  if (!row) throw notFoundSearch();
  return row;
}

/** One `UPDATE ... WHERE id AND status IN (expected)`; zero rows = 409 `ASSISTED_STATE_CHANGED` (design section 3). */
export async function transition(
  trx: Knex.Transaction,
  id: string,
  from: readonly SearchStatus[],
  to: SearchStatus,
  patch: Record<string, unknown> = {},
): Promise<SearchRow> {
  const rows = (await trx('assisted_searches')
    .where({ id })
    .whereIn('status', [...from])
    .update({ status: to, ...patch })
    .returning('*')) as SearchRow[];
  if (!rows[0]) throw stateChanged();
  return rows[0];
}

export async function agreementOf(conn: Conn, searchId: string): Promise<AgreementRow | null> {
  return ((await conn('assisted_search_agreements').where({ search_id: searchId }).first()) as AgreementRow | undefined) ?? null;
}

export async function displayNameOf(conn: Conn, userId: string | null): Promise<string | null> {
  if (!userId) return null;
  const row = (await conn('profiles').where({ user_id: userId }).first('display_name')) as { display_name: string } | undefined;
  return row?.display_name ?? null;
}

/** The charge that paid for this search, if any (a late or second payment is an orphan and has `applied_at` null). */
export async function appliedChargeId(conn: Conn, searchId: string): Promise<string | null> {
  const row = (await conn('assisted_search_charges').where({ search_id: searchId }).whereNotNull('applied_at').first('charge_id')) as
    | { charge_id: string }
    | undefined;
  return row?.charge_id ?? null;
}

// ---- notifications (payload: ids and names only, never phone numbers or free text of third parties) ----------

export const notifyUsers = (trx: Knex.Transaction, userIds: readonly string[], code: string, kind: string, payload: Record<string, unknown> = {}) =>
  notifyEach(trx, userIds, code, { kind, ...payload });

/** Every active Admin, once per `dedupeKey` when one is given. */
export async function notifyAdmins(trx: Knex.Transaction, code: string, kind: string, payload: Record<string, unknown>, dedupeKey?: string) {
  if (dedupeKey) return notifyAdminsOnce(trx, code, dedupeKey, { kind, ...payload });
  return notifyEach(trx, await adminRecipients(trx), code, { kind, ...payload });
}

/** Third-party landlord contact details are dropped when a search closes (privacy policy, design 02 section 10 of the reconciliation). */
export async function clearLandlordContacts(trx: Knex.Transaction, searchId: string): Promise<void> {
  await trx('assisted_search_candidates').where({ search_id: searchId }).update({ landlord_name: null, landlord_phone: null });
}
