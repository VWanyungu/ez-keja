// Mirrors design 02 sections 2 and 4 (earnings ledger). Amounts are whole KES; payouts are recorded, never sent by the app.

export type EarningKind = 'weekly_verification' | 'building_approved' | 'assisted_search' | 'caretaker_vacancy_report' | 'adjustment';

export interface EarningEntry {
  id: string;
  kind: EarningKind;
  /** Signed: a reversal is a negative row pointing at the original. */
  amountKes: number;
  createdAt: string;
  note: string | null;
  reversalOf: string | null;
  buildingName?: string | null;
}

export interface EarningPayout {
  id: string;
  amountKes: number;
  mpesaReceipt: string;
  paidAt: string;
  periodFrom?: string | null;
  periodTo?: string | null;
  note?: string | null;
  voidedAt?: string | null;
  voidReason?: string | null;
}

export interface Balance {
  earnedKes: number;
  reversedKes: number;
  paidKes: number;
  balanceKes: number;
}

/** `GET /me/earnings` and `GET /admin/earnings/users/:id`. */
export interface EarningsLedger extends Partial<Balance> {
  balanceKes: number;
  entries: EarningEntry[];
  payouts: EarningPayout[];
  nextCursor?: string | null;
  user?: { displayName: string; email?: string | null; phone?: string | null } | null;
}

export interface EarningsSummaryRow extends Balance {
  userId: string;
  displayName: string;
  agentType?: 'agent' | 'caretaker' | null;
}

export interface Period {
  from?: string;
  to?: string;
}

export interface PayoutInput {
  userId: string;
  amountKes: number;
  mpesaReceipt: string;
  paidAt: string;
  periodFrom?: string;
  periodTo?: string;
}
