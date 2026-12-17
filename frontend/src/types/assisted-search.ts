// Mirrors the contract in Documentation/architecture/release2/02-assisted-search-earnings.md section 4. The backend answers for
// the detail screens are not frozen yet, so every optional field below is one the UI tolerates being absent.

export type AssistedStatus =
  | 'draft'
  | 'awaiting_payment'
  | 'paid'
  | 'assigned'
  | 'searching'
  | 'viewings_arranged'
  | 'refund_pending'
  | 'completed'
  | 'refunded'
  | 'cancelled';

export const CLOSED_STATUSES: readonly AssistedStatus[] = ['completed', 'refunded', 'cancelled'];
/** The agent is working the search (it counts against capacity). */
export const WORKING_STATUSES: readonly AssistedStatus[] = ['assigned', 'searching', 'viewings_arranged', 'refund_pending'];

export type ChargeStatus = 'pending' | 'succeeded' | 'failed' | 'expired';

export interface AssistedTerms {
  id: string;
  version: string;
  priceKes: number;
  refundKes: number;
  maxViewings: number;
  windowDays: number;
  bodyEn: string;
  bodySw: string;
  effectiveAt?: string;
}

export interface Requirements {
  areaId: string;
  budgetKes: number;
  spaceCategoryId: string;
  /** `YYYY-MM-DD`. */
  moveInDate: string;
  notes: string | null;
}

export interface Agreement extends Requirements {
  termsId: string;
  areaName?: string;
  priceKes: number;
  refundKes: number;
  retainedKes: number;
  maxViewings: number;
  windowDays: number;
  acceptedAt: string;
}

export interface Candidate {
  id: string;
  kind: 'listed' | 'unlisted';
  title: string;
  addressText: string | null;
  rentKes: number | null;
  description: string | null;
  /** Unlisted units are shown as "Not Azkeja-verified". */
  azkejaVerified: boolean;
  spaceTypeId?: string | null;
  sharedAt: string | null;
  // Agent and Admin only: the API never sends these to the hunter.
  landlordName?: string | null;
  landlordPhone?: string | null;
  agentCheckedAt?: string | null;
  agentCheckedNote?: string | null;
  landlordPermission?: 'not_asked' | 'granted' | 'refused';
  permissionFileId?: string | null;
  promotedBuildingId?: string | null;
}

export type ViewingStatus = 'scheduled' | 'done' | 'no_show' | 'cancelled_by_hunter' | 'cancelled_by_agent';

export interface AssistedViewing {
  id: string;
  candidateId: string;
  scheduledFor: string;
  status: ViewingStatus;
}

export interface TimeEntry {
  id: string;
  workedOn: string;
  minutes: number;
  note: string | null;
}

export interface AssistedSearchSummary extends Requirements {
  id: string;
  status: AssistedStatus;
  areaName?: string;
  createdAt: string;
  agentName?: string | null;
  dueAt?: string | null;
  /** Admin lists: the hunter, and the flags behind the queue tabs. */
  hunterName?: string;
  disputedAt?: string | null;
  orphanPayment?: boolean;
  overdue?: boolean;
}

export interface AssistedSearchDetail extends AssistedSearchSummary {
  agreement: Agreement | null;
  chargeId?: string | null;
  chargeStatus: ChargeStatus | null;
  candidates: Candidate[];
  viewings: AssistedViewing[];
  assignedAt?: string | null;
  startedAt?: string | null;
  outcome?: 'found' | 'nothing_found' | null;
  outcomeSummary?: string | null;
  refundKes?: number | null;
  refundedAt?: string | null;
  disputeReason?: string | null;
  cancelReason?: string | null;
  closedAt?: string | null;
}

export interface Person {
  id?: string;
  displayName: string;
  email?: string | null;
  phone?: string | null;
}

/** The agent's and Admin's view of one search: the hunter's contact is only sent while it is open. */
export interface AssistedSearchWork extends AssistedSearchDetail {
  hunter: Person | null;
  agent?: Person | null;
  timeEntries: TimeEntry[];
  minutesLogged?: number;
  charge?: { id: string; status: ChargeStatus; appliedAt: string | null } | null;
}

export interface AgentCapacity {
  openCount: number;
  maxOpen: number;
  minutesThisWeek: number;
  weeklyMinutesCap: number;
}

export interface AssistedAgent extends AgentCapacity {
  userId: string;
  displayName: string;
  email?: string | null;
  isActive: boolean;
}

export interface AcceptAndPayInput {
  termsId: string;
  acceptRefundTerms: true;
  msisdn: string;
}

export interface AcceptAndPayResult {
  status: AssistedStatus;
  chargeId: string;
  chargeStatus: ChargeStatus;
}

export interface UnlistedCandidateInput {
  kind: 'unlisted';
  title: string;
  addressText: string;
  rentKes: number;
  description?: string;
  landlordName?: string;
  landlordPhone?: string;
}

export type CandidateInput = { kind: 'listed'; spaceTypeId: string } | UnlistedCandidateInput;

export interface AdminReport {
  total: number;
  revenueKes: number;
  refundsKes: number;
  minutes: number;
  byStatus?: Partial<Record<AssistedStatus, number>>;
}
