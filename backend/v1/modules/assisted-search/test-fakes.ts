import type { Knex } from 'knex';
import type { ChargeSnapshot, ChargeStatus, ChargePurpose, PaymentsPort } from '../payments/port.js';
import { getPurposeHandlers, setPaymentsPort, type ChargeRow } from '../payments/port.js';
import { generateUuidV7 } from '../../lib/uuid.js';
import db from '../../db/knex.js';
import { registerAssistedSearchPurpose } from './payment-handler.js';

/**
 * In-memory stand-in for the payments module (design 02 section 9): charges that can succeed, fail, expire and succeed
 * twice, and refunds that are recorded in memory. Test-only; the real port is P1's. It never talks to M-Pesa.
 */
interface FakeCharge extends ChargeRow {
  status: ChargeStatus;
  failureCode: string | null;
}

export interface FakePayments {
  port: PaymentsPort;
  charges: Map<string, FakeCharge>;
  refunds: Array<{ id: string; chargeId: string; amountKes: number; reason: string; actorUserId: string | undefined }>;
  createCalls: number;
  /** Makes the next createCharge throw (provider down). */
  failNextCreate: boolean;
  /** Settles a pending charge as the callback would: runs the registered handler in a transaction. Returns false when not pending. */
  succeed(chargeId: string, opts?: { receipt?: string; force?: boolean }): Promise<boolean>;
  fail(chargeId: string, code?: string): Promise<void>;
  expire(chargeId: string): Promise<void>;
  lastChargeId(): string;
  install(): void;
  uninstall(): void;
}

export function createFakePayments(): FakePayments {
  const charges = new Map<string, FakeCharge>();
  const refunds: FakePayments['refunds'] = [];
  let order: string[] = [];

  const fake: FakePayments = {
    charges,
    refunds,
    createCalls: 0,
    failNextCreate: false,
    port: {
      async createCharge(input) {
        fake.createCalls += 1;
        if (fake.failNextCreate) {
          fake.failNextCreate = false;
          throw new Error('provider down');
        }
        const id = generateUuidV7();
        charges.set(id, {
          id, userId: input.userId, purpose: input.purpose as ChargePurpose, referenceId: input.referenceId, amountKes: input.amountKes,
          mpesaReceipt: null, paidAt: new Date(), status: 'pending', failureCode: null,
        });
        order.push(id);
        await db('payment_charges').insert({ id, user_id: input.userId, purpose: input.purpose, reference_id: input.referenceId, amount_kes: input.amountKes, msisdn: input.msisdn, provider: 'fake', status: 'pending' });
        return { chargeId: id, status: 'pending' };
      },
      async refund(input, ctx) {
        const charge = charges.get(input.chargeId);
        if (!charge || charge.status !== 'succeeded') throw new Error('refund of a charge that did not succeed');
        const id = generateUuidV7();
        // The search row's refund_id is a real foreign key, so the refund is a real row, written in the caller's transaction like P1's.
        await (ctx?.trx ?? db)('payment_refunds').insert({ id, charge_id: input.chargeId, amount_kes: input.amountKes, reason: input.reason, requested_by: ctx?.actorUserId });
        refunds.push({ id, chargeId: input.chargeId, amountKes: input.amountKes, reason: input.reason, actorUserId: ctx?.actorUserId });
        return id;
      },
      async getCharge(chargeId): Promise<ChargeSnapshot | null> {
        const c = charges.get(chargeId);
        return c ? { id: c.id, status: c.status, failureCode: c.failureCode, mpesaReceipt: c.mpesaReceipt } : null;
      },
    },
    async succeed(chargeId, opts = {}) {
      const charge = charges.get(chargeId);
      if (!charge) throw new Error('unknown charge');
      if (charge.status !== 'pending' && !opts.force) return false; // a repeated callback is a no-op, like the real settler
      charge.status = 'succeeded';
      charge.mpesaReceipt = opts.receipt ?? `FAKE${chargeId.slice(-8).toUpperCase()}`;
      charge.paidAt = new Date();
      registerAssistedSearchPurpose();
      await db('payment_charges').where({ id: chargeId }).update({ status: 'succeeded', mpesa_receipt: charge.mpesaReceipt, paid_at: charge.paidAt, settled_at: db.fn.now() });
      await db.transaction((trx: Knex.Transaction) => getPurposeHandlers(charge.purpose)!.onSucceeded(trx, { ...charge }));
      return true;
    },
    async fail(chargeId, code = 'USER_CANCELLED') {
      const c = charges.get(chargeId)!;
      c.status = 'failed';
      c.failureCode = code;
      await db('payment_charges').where({ id: chargeId }).update({ status: 'failed', failure_code: code });
    },
    async expire(chargeId) {
      charges.get(chargeId)!.status = 'expired';
      await db('payment_charges').where({ id: chargeId }).update({ status: 'expired' });
    },
    lastChargeId: () => order[order.length - 1]!,
    install: () => setPaymentsPort(fake.port),
    uninstall: () => {
      setPaymentsPort(null);
      order = [];
    },
  };
  return fake;
}
