import type { Knex } from 'knex';
import { serviceUnavailable } from '../../lib/http-error.js';

/**
 * The published payments contract (release 2 design 01 section 3). Foundation file: the types, the
 * purpose registry and the port holder are final; Agent P1 (payments) installs the real port at boot with
 * `setPaymentsPort` and writes everything else under modules/payments/. Other areas (pass, assisted
 * search) code against THIS file only, and tests install an in-memory fake with `setPaymentsPort`.
 */
export type ChargePurpose = 'pass' | 'assisted_search';
export type ChargeStatus = 'pending' | 'succeeded' | 'failed' | 'expired';

export interface ChargeRow {
  id: string;
  userId: string;
  purpose: ChargePurpose;
  referenceId: string;
  amountKes: number;
  mpesaReceipt: string | null;
  paidAt: Date;
}

export interface ChargeSnapshot {
  id: string;
  status: ChargeStatus;
  failureCode: string | null;
  mpesaReceipt: string | null;
}

export interface PaymentsPort {
  createCharge(input: {
    userId: string;
    purpose: ChargePurpose;
    amountKes: number;
    msisdn: string;
    referenceId: string;
  }): Promise<{ chargeId: string; status: 'pending' }>;
  /** Records a refund (money is paid out by hand, design 01 D4). Pass `ctx.trx` to compose in the caller's transaction. */
  refund(
    input: { chargeId: string; amountKes: number; reason: string },
    ctx?: { actorUserId: string; trx?: Knex.Transaction },
  ): Promise<string>;
  /** Current state of a charge (may query the provider lazily). Null when the id is unknown. Added by the reconciliation: assisted search shows `chargeStatus`. */
  getCharge(chargeId: string): Promise<ChargeSnapshot | null>;
}

export interface PurposeHandlers {
  /** Runs exactly once, inside the transaction that marks the charge succeeded. Must not call the network. */
  onSucceeded(trx: Knex.Transaction, charge: ChargeRow): Promise<void>;
  onRefunded?(
    trx: Knex.Transaction,
    charge: ChargeRow,
    refund: { id: string; amountKes: number; full: boolean },
  ): Promise<void>;
}

const purposes = new Map<ChargePurpose, PurposeHandlers>();

/** Each purpose registers once at module load (pass: P1; assisted_search: P2). A second registration replaces the first (tests). */
export function registerPurpose(purpose: ChargePurpose, handlers: PurposeHandlers): void {
  purposes.set(purpose, handlers);
}

/** Used by the payments service when settling. Undefined = unregistered, which must fail closed. */
export function getPurposeHandlers(purpose: ChargePurpose): PurposeHandlers | undefined {
  return purposes.get(purpose);
}

let port: PaymentsPort | null = null;

export function setPaymentsPort(next: PaymentsPort | null): void {
  port = next;
}

/** 503 `PAYMENTS_UNAVAILABLE` until P1's module has installed the port (or a test its fake). */
export function getPaymentsPort(): PaymentsPort {
  if (!port) throw serviceUnavailable('Payments are not available.', { code: 'PAYMENTS_UNAVAILABLE' });
  return port;
}
