// Mirrors backend/v1/modules/earnings/service.ts (P2, merged). Amounts are whole KES; payouts are recorded, never sent by the app.

export type EarningKind = 'weekly_verification' | 'building_approved' | 'assisted_search' | 'caretaker_vacancy_report' | 'adjustment';

export interface EarningEntry {
  id: string;
  kind: EarningKind;
  /** Signed: a reversal is a negative row pointing at the original. */
  amountKes: number;
  createdAt: string;
  note: string | null;
  reversalOf: string | null;
  buildingName: string | null;
}

export interface EarningPayout {
  id: string;
  amountKes: number;
  mpesaReceipt: string;
  paidAt: string;
  periodFrom: string | null;
  periodTo: string | null;
  note: string | null;
  voidedAt: string | null;
  voidReason: string | null;
}

export interface Balance {
  earnedKes: number;
  reversedKes: number;
  paidKes: number;
  balanceKes: number;
}

/** `GET /me/earnings` and (with the person's name) `GET /admin/earnings/users/:id`. `balance` and `payouts` repeat on every page. */
export interface EarningsLedger {
  balance: Balance;
  entries: EarningEntry[];
  payouts: EarningPayout[];
  nextCursor: string | null;
  userId?: string;
  displayName?: string;
}

export interface EarningsSummaryRow extends Balance {
  userId: string;
  displayName: string | null;
  byKind: Partial<Record<EarningKind, { earnedKes: number; reversedKes: number }>>;
}

export interface EarningsSummary {
  users: EarningsSummaryRow[];
  totals: Balance;
  /** Approvals revoked after they paid out: a reversal is a manual decision. */
  flags: Array<{ entryId: string; userId: string; buildingId: string | null; caseId: string }>;
}

export interface Period {
  /** `YYYY-MM-DD`, inclusive (UTC days, as the API reads them). */
  from?: string;
  to?: string;
}

export interface PayoutInput {
  userId: string;
  amountKes: number;
  mpesaReceipt: string;
  /** ISO time of the M-Pesa payment. */
  paidAt: string;
  periodFrom?: string;
  periodTo?: string;
  note?: string;
}
