/**
 * The assisted search state machine (design 02 section 3). The same table is enforced in the database by
 * `guard_assisted_search_update` (migration 20261219120046), so a missing step here fails loudly instead of corrupting a row.
 */
export const SEARCH_STATUSES = [
  'draft', 'awaiting_payment', 'paid', 'assigned', 'searching', 'viewings_arranged', 'refund_pending', 'completed', 'refunded', 'cancelled',
] as const;
export type SearchStatus = (typeof SEARCH_STATUSES)[number];

export const TRANSITIONS: Readonly<Record<SearchStatus, readonly SearchStatus[]>> = {
  draft: ['awaiting_payment', 'cancelled'],
  awaiting_payment: ['paid', 'cancelled'],
  paid: ['assigned', 'cancelled'],
  assigned: ['searching', 'cancelled'],
  searching: ['viewings_arranged', 'completed', 'refund_pending', 'cancelled'],
  viewings_arranged: ['completed', 'refund_pending', 'cancelled'],
  refund_pending: ['refunded', 'searching'],
  completed: ['refunded'],
  refunded: [],
  cancelled: [],
};

export const canTransition = (from: SearchStatus, to: SearchStatus): boolean => TRANSITIONS[from].includes(to);

/** Closed for good: nothing more is done, and the hunter may start another search. */
export const CLOSED_STATUSES: readonly SearchStatus[] = ['completed', 'refunded', 'cancelled'];
/** An agent is working on it (counts against the agent's `max_open`). */
export const AGENT_OPEN_STATUSES: readonly SearchStatus[] = ['assigned', 'searching', 'viewings_arranged', 'refund_pending'];
/** Paid for and not yet closed: counts against the platform's total capacity. */
export const COMMITTED_STATUSES: readonly SearchStatus[] = ['paid', ...AGENT_OPEN_STATUSES];
/** The agent still sees the hunter's contact details (design 10 question 5). */
export const CONTACT_VISIBLE_STATUSES: readonly SearchStatus[] = ['assigned', 'searching', 'viewings_arranged', 'refund_pending'];

/** Agent pay and money amounts: whole KES. A full refund on cancel, the agreed `refund_kes` on nothing found. */
export const FULL_REFUND_CANCEL_STATUSES: readonly SearchStatus[] = ['paid', 'assigned'];
