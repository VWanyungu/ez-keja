import type { Knex } from 'knex';
import db from '../../db/knex.js';
import { writeAudit } from '../../lib/audit.js';
import { badRequest, conflict, HttpError, notFound } from '../../lib/http-error.js';
import type { Env } from '../../lib/http-config.js';
import { EVENT_PAYMENT_FAILED, EVENT_REFUND_RECORDED, EVENT_RECONCILIATION_ANOMALY, createNotifications, notifyAdminsOnce } from '../../lib/notify.js';
import { getPurposeHandlers, setPaymentsPort, getPaymentsPort, type ChargePurpose, type ChargeRow, type ChargeSnapshot, type ChargeStatus, type PaymentsPort } from './port.js';
import { normaliseMsisdn, maskPayload } from './msisdn.js';
import { createProviderFromEnv } from './provider-factory.js';
import { failureCodeFor, ProviderRejectedError, type PaymentProvider } from './provider.js';
import { registerAllPurposes } from './register-purposes.js';

type Conn = Knex | Knex.Transaction;

export const MAX_AMOUNT_KES = 150_000;
/** Lazy query rule (design 01 section 4): a pending charge older than this, queried at most this often. */
const LAZY_MIN_AGE_S = 20;
const LAZY_MIN_GAP_S = 15;
const INITIATION_GRACE_S = 120;

// Registered once per process (the API, or the cron job): a test may then replace one purpose's handler without it being undone.
let purposesRegistered = false;
export function ensureRegistered(): void {
  if (purposesRegistered) return;
  purposesRegistered = true;
  registerAllPurposes();
}

// ---- provider holder --------------------------------------------------------------------------

let provider: PaymentProvider | null = null;

/** Tests install the fake here; `null` goes back to the environment's choice. */
export function setPaymentsProvider(next: PaymentProvider | null): void {
  provider = next;
}

export function getProvider(env: Env = process.env): PaymentProvider {
  if (!provider) provider = createProviderFromEnv(env, (body) => handlePaymentCallback(body, { ip: null }));
  return provider;
}

const verifyWithQuery = (env: Env = process.env): boolean => (env.MPESA_VERIFY_WITH_QUERY ?? '').trim() !== '0';
export const pendingTtlSeconds = (env: Env = process.env): number => {
  const n = Number((env.PAYMENT_PENDING_TTL_SECONDS ?? '').trim());
  return Number.isInteger(n) && n >= 30 ? n : 600;
};

// ---- rows ---------------------------------------------------------------------------------------

export interface ChargeRecord {
  id: string;
  user_id: string;
  purpose: ChargePurpose;
  reference_id: string;
  amount_kes: number;
  msisdn: string;
  provider: 'daraja' | 'fake';
  status: ChargeStatus;
  merchant_request_id: string | null;
  checkout_request_id: string | null;
  mpesa_receipt: string | null;
  failure_code: string | null;
  failure_desc: string | null;
  paid_at: Date | null;
  settled_at: Date | null;
  callback_at: Date | null;
  last_queried_at: Date | null;
  query_count: number;
  created_at: Date;
  updated_at: Date;
}

export const toChargeRow = (c: ChargeRecord): ChargeRow => ({
  id: c.id,
  userId: c.user_id,
  purpose: c.purpose,
  referenceId: c.reference_id,
  amountKes: c.amount_kes,
  mpesaReceipt: c.mpesa_receipt,
  paidAt: c.paid_at ?? c.settled_at ?? new Date(),
});

type EventKind = 'initiate' | 'callback' | 'query' | 'sweep';
type EventOutcome = 'applied' | 'duplicate' | 'amount_mismatch' | 'unknown_charge' | 'rejected' | 'late_success' | 'verify_failed';

/** Events are append-only, so phone numbers are masked here, when the row is written. */
export async function recordEvent(
  conn: Conn,
  e: { chargeId: string | null; kind: EventKind; outcome: EventOutcome; checkoutRequestId?: string | null; resultCode?: number | null; payload?: unknown; ip?: string | null },
): Promise<void> {
  await conn('payment_events').insert({
    charge_id: e.chargeId,
    kind: e.kind,
    checkout_request_id: e.checkoutRequestId ?? null,
    result_code: e.resultCode ?? null,
    payload: JSON.stringify(maskPayload(e.payload ?? {})),
    outcome: e.outcome,
    source_ip: e.ip && /^[0-9a-f.:]+$/i.test(e.ip) ? e.ip : null,
  });
}

const getRecord = (conn: Conn, id: string): Promise<ChargeRecord | undefined> => conn('payment_charges').where({ id }).first() as Promise<ChargeRecord | undefined>;

/** A transaction that settles one charge. `onSucceeded` is the purpose's own work and must not call the network. */
async function adminAlert(code: string, dedupeKey: string, payload: Record<string, unknown>): Promise<void> {
  await db.transaction((trx) => notifyAdminsOnce(trx, EVENT_RECONCILIATION_ANOMALY, `${code}:${dedupeKey}`, { kind: code, ...payload }));
}

// ---- createCharge -----------------------------------------------------------------------------

export async function createCharge(input: Parameters<PaymentsPort['createCharge']>[0]): Promise<{ chargeId: string; status: 'pending' }> {
  ensureRegistered();
  if (!Number.isInteger(input.amountKes) || input.amountKes < 1 || input.amountKes > MAX_AMOUNT_KES) {
    throw badRequest(`Amount must be a whole number of shillings from 1 to ${MAX_AMOUNT_KES}.`, { code: 'INVALID_AMOUNT' });
  }
  const msisdn = normaliseMsisdn(input.msisdn);
  if (!getPurposeHandlers(input.purpose)) throw new Error(`No payment handler registered for purpose "${input.purpose}"`); // fail closed
  const p = getProvider();

  const pendingFor = () => db('payment_charges').where({ user_id: input.userId, purpose: input.purpose, reference_id: input.referenceId, status: 'pending' }).first('id');
  const existing = await pendingFor();
  if (existing) return { chargeId: (existing as { id: string }).id, status: 'pending' };

  let chargeId: string;
  try {
    const [row] = (await db('payment_charges')
      .insert({ user_id: input.userId, purpose: input.purpose, reference_id: input.referenceId, amount_kes: input.amountKes, msisdn, provider: p.name })
      .returning('id')) as Array<{ id: string }>;
    chargeId = row!.id;
  } catch (err) {
    // Two requests raced: the unique pending index kept one.
    if ((err as { code?: string }).code === '23505') {
      const raced = await pendingFor();
      if (raced) return { chargeId: (raced as { id: string }).id, status: 'pending' };
    }
    throw err;
  }

  try {
    const { merchantRequestId, checkoutRequestId } = await p.initiate({
      chargeId,
      amountKes: input.amountKes,
      msisdn,
      accountRef: chargeId.replace(/-/g, '').slice(0, 12),
      description: 'Azkeja',
    });
    await db('payment_charges').where({ id: chargeId }).update({ merchant_request_id: merchantRequestId, checkout_request_id: checkoutRequestId });
    await recordEvent(db, { chargeId, kind: 'initiate', outcome: 'applied', checkoutRequestId, payload: { purpose: input.purpose, amountKes: input.amountKes, msisdn } });
  } catch (err) {
    if (err instanceof ProviderRejectedError) {
      await db.transaction(async (trx) => {
        await trx('payment_charges').where({ id: chargeId, status: 'pending' }).update({ status: 'failed', failure_code: 'provider_rejected', failure_desc: err.message.slice(0, 300) });
        await recordEvent(trx, { chargeId, kind: 'initiate', outcome: 'rejected', payload: { code: err.code, message: err.message } });
      });
      throw new HttpError(502, 'The payment provider refused the request. Please try again.', { code: 'PAYMENT_PROVIDER_ERROR', expose: true });
    }
    // Unconfirmed (timeout, 5xx): the prompt may have reached the phone. Stay pending; the sweeper fails it after the grace period.
    await recordEvent(db, { chargeId, kind: 'initiate', outcome: 'rejected', payload: { unconfirmed: true, message: err instanceof Error ? err.message : String(err) } });
  }
  return { chargeId, status: 'pending' };
}

// ---- settlement ---------------------------------------------------------------------------------

export type SettleOutcome = 'applied' | 'late_success' | 'duplicate' | 'rejected' | 'unknown_charge';

interface EventCtx {
  kind: EventKind;
  resultCode?: number | null;
  payload?: unknown;
  ip?: string | null;
}

/**
 * Design 01 D3: one transaction takes the row lock, flips `pending|expired` to `succeeded` and runs the
 * purpose's `onSucceeded`. If the handler throws, everything rolls back and the charge stays pending for the sweeper.
 */
export async function settleSucceeded(
  chargeId: string,
  info: { receipt: string | null; paidAt: Date | null },
  ctx: EventCtx,
): Promise<SettleOutcome> {
  ensureRegistered();
  try {
    return await db.transaction(async (trx) => {
      const charge = (await trx('payment_charges').where({ id: chargeId }).forUpdate().first()) as ChargeRecord | undefined;
      if (!charge) return 'unknown_charge';
      const ev = { chargeId, kind: ctx.kind, checkoutRequestId: charge.checkout_request_id, resultCode: ctx.resultCode ?? 0, payload: ctx.payload, ip: ctx.ip };
      if (charge.status === 'succeeded') {
        // A replay. A statement or callback receipt may still fill a missing one.
        if (info.receipt && !charge.mpesa_receipt) await trx('payment_charges').where({ id: chargeId }).update({ mpesa_receipt: info.receipt });
        await recordEvent(trx, { ...ev, outcome: 'duplicate' });
        return 'duplicate';
      }
      if (charge.status === 'failed') {
        // Real money against a charge we already failed: never grant silently, tell the Admins.
        await recordEvent(trx, { ...ev, outcome: 'rejected' });
        await notifyAdminsOnce(trx, EVENT_RECONCILIATION_ANOMALY, `success-on-failed:${chargeId}`, { kind: 'success_on_failed_charge', chargeId });
        return 'rejected';
      }
      const handlers = getPurposeHandlers(charge.purpose);
      if (!handlers) throw new Error(`No payment handler registered for purpose "${charge.purpose}"`);
      const wasExpired = charge.status === 'expired';
      const [row] = (await trx('payment_charges')
        .where({ id: chargeId })
        .whereIn('status', ['pending', 'expired'])
        .update({
          status: 'succeeded',
          settled_at: trx.fn.now(),
          paid_at: info.paidAt ?? trx.fn.now(),
          mpesa_receipt: info.receipt ?? charge.mpesa_receipt,
          failure_code: null,
          failure_desc: null,
          ...(ctx.kind === 'callback' ? { callback_at: trx.fn.now() } : {}),
        })
        .returning('*')) as ChargeRecord[];
      if (!row) return 'duplicate';
      await handlers.onSucceeded(trx, toChargeRow(row));
      await writeAudit(trx, { actorUserId: null, actorType: 'system', action: 'payment.settled', objectType: 'payment_charge', objectId: chargeId, changes: { purpose: row.purpose, amountKes: row.amount_kes, via: ctx.kind, late: wasExpired } });
      await recordEvent(trx, { ...ev, outcome: wasExpired ? 'late_success' : 'applied' });
      return wasExpired ? 'late_success' : 'applied';
    });
  } catch (err) {
    const e = err as { code?: string; constraint?: string };
    if (e.code === '23505' && e.constraint === 'ux_pc_receipt') {
      await recordEvent(db, { chargeId, kind: ctx.kind, outcome: 'rejected', resultCode: ctx.resultCode ?? 0, payload: { reason: 'duplicate_receipt' }, ip: ctx.ip });
      await adminAlert('duplicate_receipt', chargeId, { chargeId });
      return 'rejected';
    }
    throw err;
  }
}

/** pending to failed. A late failure for a charge that already settled or expired changes nothing. */
export async function settleFailed(chargeId: string, failure: { code: string; desc: string | null }, ctx: EventCtx, notify = true): Promise<SettleOutcome> {
  return db.transaction(async (trx) => {
    const charge = (await trx('payment_charges').where({ id: chargeId }).forUpdate().first()) as ChargeRecord | undefined;
    if (!charge) return 'unknown_charge';
    const ev = { chargeId, kind: ctx.kind, checkoutRequestId: charge.checkout_request_id, resultCode: ctx.resultCode ?? null, payload: ctx.payload, ip: ctx.ip };
    if (charge.status !== 'pending') {
      await recordEvent(trx, { ...ev, outcome: 'duplicate' });
      return 'duplicate';
    }
    await trx('payment_charges')
      .where({ id: chargeId, status: 'pending' })
      .update({ status: 'failed', failure_code: failure.code, failure_desc: failure.desc?.slice(0, 300) ?? null, ...(ctx.kind === 'callback' ? { callback_at: trx.fn.now() } : {}) });
    await recordEvent(trx, { ...ev, outcome: 'applied' });
    if (notify) {
      await createNotifications(trx, [{ userId: charge.user_id, eventCode: EVENT_PAYMENT_FAILED, payload: { chargeId, purpose: charge.purpose, amountKes: charge.amount_kes, failureCode: failure.code } }]);
    }
    return 'applied';
  });
}

/** Pending past its TTL and still not terminal: expired. Money that arrives later still settles (`late_success`). */
export async function expireCharge(chargeId: string): Promise<boolean> {
  return db.transaction(async (trx) => {
    const [row] = (await trx('payment_charges').where({ id: chargeId, status: 'pending' }).update({ status: 'expired' }).returning('*')) as ChargeRecord[];
    if (!row) return false;
    await recordEvent(trx, { chargeId, kind: 'sweep', outcome: 'applied', checkoutRequestId: row.checkout_request_id, payload: { expired: true } });
    await createNotifications(trx, [{ userId: row.user_id, eventCode: EVENT_PAYMENT_FAILED, payload: { chargeId, purpose: row.purpose, amountKes: row.amount_kes, failureCode: 'expired' } }]);
    return true;
  });
}

// ---- callback -------------------------------------------------------------------------------------

/**
 * Design 01 D1: the callback is a hint and a receipt carrier. Success needs the right amount and (unless
 * MPESA_VERIFY_WITH_QUERY=0) an STK Query that agrees. Never throws for a decided event: the route answers 200 either way.
 */
export async function handlePaymentCallback(body: unknown, ctx: { ip: string | null }): Promise<'ignored' | SettleOutcome | 'pending'> {
  ensureRegistered();
  const p = getProvider();
  const parsed = p.parseCallback(body);
  if (!parsed) {
    await recordEvent(db, { chargeId: null, kind: 'callback', outcome: 'rejected', payload: { malformed: true, body }, ip: ctx.ip });
    return 'ignored';
  }
  const charge = (await db('payment_charges').where({ checkout_request_id: parsed.checkoutRequestId }).first()) as ChargeRecord | undefined;
  const evPayload = { resultCode: parsed.resultCode, resultDesc: parsed.resultDesc, receipt: parsed.receipt, amount: parsed.amount, msisdn: parsed.msisdn };
  if (!charge) {
    await recordEvent(db, { chargeId: null, kind: 'callback', outcome: 'unknown_charge', checkoutRequestId: parsed.checkoutRequestId, resultCode: parsed.resultCode, payload: evPayload, ip: ctx.ip });
    return 'ignored';
  }
  const eventCtx: EventCtx = { kind: 'callback', resultCode: parsed.resultCode, payload: evPayload, ip: ctx.ip };

  if (parsed.resultCode !== 0) {
    return settleFailed(charge.id, { code: failureCodeFor(parsed.resultCode), desc: parsed.resultDesc }, eventCtx);
  }
  if (parsed.amount !== charge.amount_kes) {
    await recordEvent(db, { chargeId: charge.id, kind: 'callback', outcome: 'amount_mismatch', checkoutRequestId: charge.checkout_request_id, resultCode: 0, payload: evPayload, ip: ctx.ip });
    await adminAlert('amount_mismatch', charge.id, { chargeId: charge.id, expectedKes: charge.amount_kes, receivedKes: parsed.amount });
    return 'pending';
  }
  if (verifyWithQuery()) {
    let agrees = false;
    try {
      agrees = (await p.query(parsed.checkoutRequestId)).state === 'success';
    } catch {
      agrees = false;
    }
    if (!agrees) {
      await recordEvent(db, { chargeId: charge.id, kind: 'callback', outcome: 'verify_failed', checkoutRequestId: charge.checkout_request_id, resultCode: 0, payload: evPayload, ip: ctx.ip });
      return 'pending'; // the sweeper asks again
    }
  }
  return settleSucceeded(charge.id, { receipt: parsed.receipt, paidAt: parsed.paidAt }, eventCtx);
}

// ---- query / sweep ----------------------------------------------------------------------------------

/** Asks the provider about one pending charge and settles it when the answer is terminal. */
export async function syncCharge(chargeId: string, kind: 'query' | 'sweep' = 'query'): Promise<ChargeRecord | undefined> {
  const charge = await getRecord(db, chargeId);
  if (!charge || charge.status !== 'pending' || !charge.checkout_request_id) return charge;
  let result;
  try {
    result = await getProvider().query(charge.checkout_request_id);
  } catch {
    await db('payment_charges').where({ id: chargeId }).update({ last_queried_at: db.fn.now(), query_count: db.raw('query_count + 1') });
    return charge;
  }
  await db('payment_charges').where({ id: chargeId }).update({ last_queried_at: db.fn.now(), query_count: db.raw('query_count + 1') });
  const ctx: EventCtx = { kind, resultCode: result.resultCode, payload: { state: result.state, resultDesc: result.resultDesc } };
  if (result.state === 'success') await settleSucceeded(chargeId, { receipt: null, paidAt: null }, ctx);
  else if (result.state === 'failed') await settleFailed(chargeId, { code: failureCodeFor(result.resultCode), desc: result.resultDesc }, ctx);
  return getRecord(db, chargeId);
}

export interface SweepResult {
  queried: number;
  settled: number;
  failed: number;
  expired: number;
  unconfirmed: number;
}

/** The settle-payments job body (design 01 section 4). Safe on two instances: rows are claimed with SKIP LOCKED and a stamp. */
export async function sweepPendingCharges(env: Env = process.env): Promise<SweepResult> {
  ensureRegistered();
  const ttl = pendingTtlSeconds(env);
  const result: SweepResult = { queried: 0, settled: 0, failed: 0, expired: 0, unconfirmed: 0 };

  // 1. No checkout id after the grace period: the provider never confirmed the push.
  const lost = (await db('payment_charges').where({ status: 'pending' }).whereNull('checkout_request_id').whereRaw(`created_at < now() - make_interval(secs => ${INITIATION_GRACE_S})`).limit(100).select('id')) as Array<{ id: string }>;
  for (const { id } of lost) {
    if ((await settleFailed(id, { code: 'initiation_unconfirmed', desc: null }, { kind: 'sweep', payload: { reason: 'no checkout id' } })) === 'applied') result.unconfirmed += 1;
  }

  // 2. Claim a batch to query: stamp it so another instance skips it.
  const claimed = (await db.raw(
    `UPDATE payment_charges SET last_queried_at = now()
      WHERE id IN (SELECT id FROM payment_charges
                    WHERE status = 'pending' AND checkout_request_id IS NOT NULL
                      AND created_at < now() - interval '60 seconds'
                      AND (last_queried_at IS NULL OR last_queried_at < now() - interval '30 seconds')
                    ORDER BY created_at LIMIT 50 FOR UPDATE SKIP LOCKED)
      RETURNING id, created_at`,
  )) as { rows: Array<{ id: string; created_at: Date }> };
  for (const { id, created_at } of claimed.rows) {
    result.queried += 1;
    const after = await syncCharge(id, 'sweep');
    if (after?.status === 'succeeded') result.settled += 1;
    else if (after?.status === 'failed') result.failed += 1;
    else if (after?.status === 'pending' && Date.now() - new Date(created_at).getTime() > ttl * 1000 && (await expireCharge(id))) result.expired += 1;
  }
  return result;
}

// ---- reads ------------------------------------------------------------------------------------------

export interface ChargeView {
  id: string;
  purpose: ChargePurpose;
  status: ChargeStatus;
  amountKes: number;
  failureCode: string | null;
  mpesaReceipt: string | null;
  createdAt: Date;
  paidAt: Date | null;
  settledAt: Date | null;
  /** When a pending charge stops waiting for the phone (the UI shows its own 120 s countdown). */
  expiresAt: Date | null;
}

export const toChargeView = (c: ChargeRecord, ttl = pendingTtlSeconds()): ChargeView => ({
  id: c.id,
  purpose: c.purpose,
  status: c.status,
  amountKes: c.amount_kes,
  failureCode: c.failure_code,
  mpesaReceipt: c.mpesa_receipt,
  createdAt: c.created_at,
  paidAt: c.paid_at,
  settledAt: c.settled_at,
  expiresAt: c.status === 'pending' ? new Date(new Date(c.created_at).getTime() + ttl * 1000) : null,
});

const dueForLazyQuery = (c: ChargeRecord): boolean => {
  const now = Date.now();
  return (
    c.status === 'pending' &&
    c.checkout_request_id !== null &&
    now - new Date(c.created_at).getTime() > LAZY_MIN_AGE_S * 1000 &&
    (c.last_queried_at === null || now - new Date(c.last_queried_at).getTime() > LAZY_MIN_GAP_S * 1000)
  );
};

/** The payer's own charge (anyone else's id is a 404). Queries lazily so the UI never depends on cron. */
export async function getOwnCharge(userId: string, chargeId: string): Promise<ChargeView> {
  ensureRegistered();
  let charge = (await db('payment_charges').where({ id: chargeId, user_id: userId }).first()) as ChargeRecord | undefined;
  if (!charge) throw notFound('Payment not found.', { code: 'CHARGE_NOT_FOUND' });
  if (dueForLazyQuery(charge)) charge = (await syncCharge(chargeId)) ?? charge;
  return toChargeView(charge);
}

export async function snapshotCharge(chargeId: string): Promise<ChargeSnapshot | null> {
  let charge = await getRecord(db, chargeId);
  if (!charge) return null;
  if (dueForLazyQuery(charge)) charge = (await syncCharge(chargeId)) ?? charge;
  return { id: charge.id, status: charge.status, failureCode: charge.failure_code, mpesaReceipt: charge.mpesa_receipt };
}

// ---- refunds (recorded only; the money is sent by hand, design 01 D4) ----------------------------------

export async function recordRefund(
  input: { chargeId: string; amountKes: number; reason: string },
  ctx?: { actorUserId: string; trx?: Knex.Transaction },
): Promise<string> {
  ensureRegistered();
  if (!ctx?.actorUserId) throw new Error('A refund needs the acting user (ctx.actorUserId).');
  const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
  if (reason.length < 3 || reason.length > 500) throw badRequest('Give a reason of 3 to 500 characters.', { code: 'INVALID_REASON' });
  if (!Number.isInteger(input.amountKes) || input.amountKes < 1) throw badRequest('Refund amount must be a whole number of shillings above zero.', { code: 'INVALID_AMOUNT' });

  const run = async (trx: Knex.Transaction): Promise<string> => {
    const charge = (await trx('payment_charges').where({ id: input.chargeId }).forUpdate().first()) as ChargeRecord | undefined;
    if (!charge) throw notFound('Payment not found.', { code: 'CHARGE_NOT_FOUND' });
    if (charge.status !== 'succeeded') throw conflict('Only a successful payment can be refunded.', { code: 'CHARGE_NOT_REFUNDABLE' });
    const sum = (await trx('payment_refunds').where({ charge_id: charge.id }).sum({ s: 'amount_kes' }).first()) as { s: string | number | null };
    const refunded = Number(sum?.s ?? 0);
    if (refunded + input.amountKes > charge.amount_kes) {
      throw conflict(`Refunds would exceed the payment: ${charge.amount_kes - refunded} KES can still be refunded.`, { code: 'REFUND_EXCEEDS_CHARGE' });
    }
    const [refund] = (await trx('payment_refunds').insert({ charge_id: charge.id, amount_kes: input.amountKes, reason, requested_by: ctx.actorUserId }).returning('id')) as Array<{ id: string }>;
    await writeAudit(trx, { actorUserId: ctx.actorUserId, actorType: 'staff', action: 'payment.refund_recorded', objectType: 'payment_refund', objectId: refund!.id, changes: { chargeId: charge.id, amountKes: input.amountKes, reason } });
    await createNotifications(trx, [{ userId: charge.user_id, eventCode: EVENT_REFUND_RECORDED, payload: { chargeId: charge.id, refundId: refund!.id, amountKes: input.amountKes, purpose: charge.purpose } }]);
    await getPurposeHandlers(charge.purpose)?.onRefunded?.(trx, toChargeRow(charge), {
      id: refund!.id,
      amountKes: input.amountKes,
      full: refunded + input.amountKes === charge.amount_kes,
    });
    return refund!.id;
  };
  return ctx.trx ? run(ctx.trx) : db.transaction(run);
}

/** The Admin sent the money from the M-Pesa portal: record the reference. Compare-and-swap, so a repeat is a 409. */
export async function markRefundPaidOut(refundId: string, adminId: string, payoutReference: string): Promise<void> {
  const ref = payoutReference.trim();
  if (ref.length < 3 || ref.length > 60) throw badRequest('Enter the M-Pesa reference of the payout.', { code: 'INVALID_REFERENCE' });
  await db.transaction(async (trx) => {
    const n = await trx('payment_refunds').where({ id: refundId, status: 'recorded' }).update({ status: 'paid_out', payout_reference: ref, paid_out_by: adminId, paid_out_at: trx.fn.now() });
    if (n === 0) {
      if (!(await trx('payment_refunds').where({ id: refundId }).first('id'))) throw notFound('Refund not found.', { code: 'REFUND_NOT_FOUND' });
      throw conflict('This refund is already marked as paid out.', { code: 'REFUND_ALREADY_PAID' });
    }
    await writeAudit(trx, { actorUserId: adminId, actorType: 'staff', action: 'payment.refund_paid_out', objectType: 'payment_refund', objectId: refundId, changes: { payoutReference: ref } });
  });
}

// ---- the port -----------------------------------------------------------------------------------------

export const paymentsPort: PaymentsPort = {
  createCharge,
  refund: recordRefund,
  getCharge: snapshotCharge,
};

/** Installs the real port unless a test (or another owner's fake) already set one. */
export function installPaymentsPort(): void {
  try {
    getPaymentsPort();
  } catch {
    setPaymentsPort(paymentsPort);
  }
}
