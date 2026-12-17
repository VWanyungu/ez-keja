// Mirrors backend/v1/modules/assisted-search/{views,service,agent-service,admin-service}.ts (P2, merged). Hunter answers never carry
// the staff-only fields below; the agent and Admin answers do.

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
  /** What the platform keeps on a nothing-found refund (price minus refund). */
  retainedKes: number;
  maxViewings: number;
  windowDays: number;
  bodyEn: string;
  bodySw: string;
  effectiveAt: string;
}

export interface Requirements {
  areaId: string;
  budgetKes: number;
  spaceCategoryId: string;
  /** `YYYY-MM-DD`. */
  moveInDate: string;
  notes: string | null;
}

/** What the answers carry: the input plus the names the screens print. */
export interface RequirementsView extends Requirements {
  areaName: string;
  spaceCategoryName: string;
}

export interface Agreement extends Requirements {
  id: string;
  termsId: string;
  lang: string;
  areaName: string;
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
  spaceTypeId: string | null;
  buildingId: string | null;
  /** Unlisted units are shown as "Not Azkeja-verified". */
  azkejaVerified: boolean;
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
  agentId: string;
  workedOn: string;
  minutes: number;
  note: string | null;
}

/** One search as every list and detail answer starts. */
export interface AssistedSearchSummary {
  id: string;
  status: AssistedStatus;
  requirements: RequirementsView;
  /** The hunter sees the agent's name only; staff also get the id. */
  agent: { displayName: string | null; id?: string } | null;
  /** Staff only. */
  client?: { id: string; displayName: string | null };
  paidAt: string | null;
  assignedAt: string | null;
  dueAt: string | null;
  startedAt: string | null;
  outcome: 'found' | 'nothing_found' | null;
  outcomeSummary: string | null;
  outcomeAt: string | null;
  closedAt: string | null;
  refund: { amountKes: number; refundedAt: string | null } | null;
  disputedAt: string | null;
  /** Staff only. */
  disputeReason?: string | null;
  cancelReason: string | null;
  createdAt: string;
}

/** `GET /assisted-searches/:id`: the page the hunter polls. */
export interface AssistedSearchDetail extends AssistedSearchSummary {
  agreement: Agreement | null;
  /** Null once there is nothing to report. */
  chargeStatus: ChargeStatus | null;
  candidates: Candidate[];
  viewings: AssistedViewing[];
}

export interface Contact {
  displayName?: string | null;
  email: string | null;
  phone: string | null;
}

/** `GET /agent/assisted-searches/:id`: the hunter's contact is only filled while the search is open. */
export interface AgentSearchDetail extends AssistedSearchDetail {
  hunter: Contact & { displayName: string | null };
  timeEntries: TimeEntry[];
}

/** `GET /admin/assisted-searches/:id`. */
export interface AdminSearchDetail extends AssistedSearchDetail {
  hunterContact: { email: string; phone: string | null };
  charges: Array<{ chargeId: string; appliedAt: string | null; createdAt: string }>;
  timeEntries: TimeEntry[];
  minutesTotal: number;
}

export interface AgentCapacity {
  /** False until Admin has switched this agent on. */
  enabled: boolean;
  open: number;
  maxOpen: number;
  minutesThisWeek: number;
  weeklyMinutesCap: number;
}

export interface AssistedAgent {
  userId: string;
  displayName: string;
  /** False for an agent Admin has not set up yet (the numbers are then the defaults). */
  configured: boolean;
  isActive: boolean;
  open: number;
  maxOpen: number;
  minutesThisWeek: number;
  weeklyMinutesCap: number;
}

export interface OrphanPayment {
  chargeId: string;
  searchId: string;
  searchStatus: AssistedStatus;
  clientId: string;
  createdAt: string;
}

export interface AcceptAndPayInput {
  termsId: string;
  acceptRefundTerms: true;
  /** Any common way of writing a Kenyan mobile number; the API normalises it. */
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
  byStatus: Partial<Record<AssistedStatus, number>>;
  grossKes: number;
  refundedKes: number;
  netKes: number;
  minutesTotal: number;
  minutesPerSearch: number;
}

/** A page as the API sends it. */
export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}
