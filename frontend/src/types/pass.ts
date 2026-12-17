/** The things the House Hunter Pass gates (backend `EntitlementFeature`). */
export type PassFeature = 'vacancies' | 'contact' | 'viewing';

/** Why a feature is locked for this viewer; `null` when nothing is. */
export type LockedReason = 'login' | 'pass' | null;

/** The `access` block that gated payloads carry (design 01, section 6). Missing keys are never read as "free". */
export interface Access {
  vacancies: boolean;
  contact: boolean;
  viewing: boolean;
  lockedReason: LockedReason;
}

export interface PassPrice {
  amountKes: number;
  durationDays: number;
}

export interface PassPeriod {
  startsAt: string;
  expiresAt: string;
  source: 'payment' | 'admin_grant';
}

/** A charge the buyer started and the backend has not settled yet. */
export interface PendingCharge {
  id: string;
  createdAt: string;
}

/** `GET /me/pass`. */
export interface MyPass {
  /** False while `PASS_REQUIRED` is off: everything is free. */
  required: boolean;
  price: PassPrice;
  /** A non-revoked pass covers now (raw data; staff and the free switch are not counted). */
  active: boolean;
  /** Open to gated features right now: switch off, staff or a pass. */
  entitled: boolean;
  current: PassPeriod | null;
  canPurchase: boolean;
  /** The expiry a purchase now would extend the pass to; null without an active pass. */
  extendsTo: string | null;
  pendingCharge: PendingCharge | null;
  /** The end of the last pass when none is active and there was one. */
  lastExpiredAt: string | null;
}

export type ChargeStatus = 'pending' | 'succeeded' | 'failed' | 'expired';

/** A payment as `GET /payments/charges[/:id]` shows it to its owner. */
export interface Charge {
  id: string;
  purpose: 'pass' | 'assisted_search';
  status: ChargeStatus;
  amountKes: number;
  /** `cancelled`, `insufficient_funds`, `wrong_pin`, `timeout`, `other`, ... */
  failureCode: string | null;
  mpesaReceipt: string | null;
  createdAt: string;
  paidAt: string | null;
  settledAt: string | null;
  /** When a pending charge stops waiting for the phone; null once settled. Not the pass expiry. */
  expiresAt: string | null;
}

export interface PurchaseResult {
  chargeId: string;
  status: 'pending';
}
