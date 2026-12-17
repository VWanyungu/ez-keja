import type { Knex } from 'knex';
import { conflict } from '../../lib/http-error.js';
import type { PrivacyHook } from '../../lib/privacy-hooks.js';
import { AGENT_OPEN_STATUSES, CLOSED_STATUSES } from './state.js';

/**
 * Erasure and export for assisted search, earnings, visits and vacancy reports (release 2 reconciliation, section 10, item 1).
 * The account is already anonymised when this runs (name "Deleted user", phone and address gone). POLICY:
 *
 *   REFUSED (precheck, 409, nothing changes): an open assisted search as the hunter (finish or cancel it, which refunds
 *     through the payments port), open searches as the assigned agent (reassign them), or an earnings balance above zero
 *     (record the payout first: money is owed). Refusing beats auto-cancelling, which would move money inside an erasure.
 *   KEPT, as financial and contract records, 7 years like the payments ledger (P1 default): assisted searches, the
 *     agreement snapshot (append-only; it holds the hunter's requirement notes, now attached to an anonymous id), earning
 *     entries and payout rows (the payout number is masked to `erased`), audit rows.
 *   BLANKED: free text that can name a person: the hunter's notes and dispute reason on the search row, the agent's time-entry
 *     and visit notes, a caretaker's report notes, and every landlord name and phone on candidates (third parties; also dropped
 *     when a search closes). Photos the person uploaded are restricted files: the core erasure queues them for the purge job.
 *   STOPPED: the agent is switched off for assisted search and their building assignments end.
 *
 * The export lists the person's own rows only; the other party (hunter or agent names, landlord details) is never included.
 */
const OPEN_FOR_CLIENT = (q: Knex.QueryBuilder) => q.whereNotIn('status', [...CLOSED_STATUSES]);

export const assistedSearchPrivacyHook: PrivacyHook = {
  name: 'assistedSearch',

  async precheckErasure(conn, userId) {
    if (await conn('assisted_searches').where({ client_id: userId }).modify(OPEN_FOR_CLIENT).first('id')) {
      throw conflict('This person has an assisted search in progress. Complete or cancel it (with its refund) before erasing the account.', { code: 'ASSISTED_SEARCH_OPEN' });
    }
    if (await conn('assisted_searches').where({ agent_id: userId }).whereIn('status', [...AGENT_OPEN_STATUSES]).first('id')) {
      throw conflict('This agent still has open assisted searches. Reassign them before erasing the account.', { code: 'ASSISTED_AGENT_HAS_OPEN_SEARCHES' });
    }
    const balance = (await conn('earning_balances_v').where({ user_id: userId }).first('balance_kes')) as { balance_kes: number } | undefined;
    if (balance && balance.balance_kes > 0) {
      throw conflict(`This person is owed KES ${balance.balance_kes}. Record the payout (or an adjustment) before erasing the account.`, { code: 'EARNINGS_BALANCE_OWED' });
    }
  },

  async erase(trx, { userId }) {
    // The free text of the search row may change after acceptance only inside an erasure (guard_assisted_search_update).
    await trx.raw("SET LOCAL khunt.erasure = 'on'");
    await trx('assisted_searches').where({ client_id: userId }).update({ notes: null, dispute_reason: null });
    await trx('assisted_search_candidates')
      .whereIn('search_id', trx('assisted_searches').where((q) => q.where({ client_id: userId }).orWhere({ agent_id: userId })).select('id'))
      .update({ landlord_name: null, landlord_phone: null });
    await trx('assisted_search_time_entries').where({ agent_id: userId }).update({ note: null });
    await trx('building_visits').where({ agent_id: userId }).update({ note: null });
    await trx('caretaker_vacancy_reports').where({ reporter_id: userId }).update({ note: null });
    await trx('earning_payouts').where({ user_id: userId }).update({ msisdn: 'erased' });
    await trx('assisted_agents').where({ user_id: userId }).update({ is_active: false });
    await trx('agent_building_assignments').where({ agent_id: userId }).whereNull('ended_at').update({ ended_at: trx.fn.now() });
  },

  async exportSection(trx, userId) {
    const text = (r: Record<string, unknown>, ...keys: string[]) => Object.fromEntries(keys.map((k) => [k, r[k] ?? null]));
    const asHunter = (await trx.raw(
      `SELECT s.id, s.status, a.name AS area, s.budget_kes, s.move_in_date::text AS move_in_date, s.notes, s.created_at, s.paid_at, s.due_at, s.outcome, s.closed_at,
              s.refund_kes, s.refunded_at, ag.price_kes, ag.refund_kes AS agreed_refund_kes, ag.accepted_at
         FROM assisted_searches s JOIN areas a ON a.id = s.area_id LEFT JOIN assisted_search_agreements ag ON ag.search_id = s.id
        WHERE s.client_id = ? ORDER BY s.created_at`,
      [userId],
    )) as { rows: Array<Record<string, unknown>> };
    const shared = (await trx.raw(
      `SELECT c.search_id, c.kind, c.title, c.address_text, c.rent_kes, c.shared_at
         FROM assisted_search_candidates c JOIN assisted_searches s ON s.id = c.search_id
        WHERE s.client_id = ? AND c.shared_at IS NOT NULL ORDER BY c.shared_at`,
      [userId],
    )) as { rows: Array<Record<string, unknown>> };
    const asAgent = (await trx('assisted_searches').where({ agent_id: userId }).orderBy('created_at').select('id', 'status', 'assigned_at', 'due_at', 'outcome', 'outcome_at')) as Array<Record<string, unknown>>;
    const time = (await trx('assisted_search_time_entries').where({ agent_id: userId }).orderBy('created_at').select('search_id', trx.raw('worked_on::text AS worked_on'), 'minutes', 'note')) as Array<Record<string, unknown>>;
    const entries = (await trx('earning_entries').where({ user_id: userId }).orderBy('created_at').select('id', 'kind', 'amount_kes', 'reversal_of', 'note', 'created_at')) as Array<Record<string, unknown>>;
    const payouts = (await trx('earning_payouts').where({ user_id: userId }).orderBy('paid_at').select('id', 'amount_kes', 'msisdn', 'mpesa_receipt', 'paid_at', 'voided_at')) as Array<Record<string, unknown>>;
    const visits = (await trx('building_visits as v').join('buildings as b', 'b.id', 'v.building_id').where('v.agent_id', userId).orderBy('v.visited_at').select('v.id', 'b.name as building', 'v.visited_at', 'v.status', 'v.note')) as Array<Record<string, unknown>>;
    const reports = (await trx('caretaker_vacancy_reports as r').join('buildings as b', 'b.id', 'r.building_id').where('r.reporter_id', userId).orderBy('r.created_at').select('r.id', 'b.name as building', 'r.old_count', 'r.new_count', 'r.note', 'r.status', 'r.created_at')) as Array<Record<string, unknown>>;
    return {
      assistedSearches: asHunter.rows.map((r) => ({ ...r, sharedCandidates: shared.rows.filter((c) => c.search_id === r.id).map((c) => text(c, 'kind', 'title', 'address_text', 'rent_kes', 'shared_at')) })),
      assignedSearches: asAgent,
      timeEntries: time,
      earningEntries: entries,
      earningPayouts: payouts,
      visits,
      vacancyReports: reports,
    };
  },
};
