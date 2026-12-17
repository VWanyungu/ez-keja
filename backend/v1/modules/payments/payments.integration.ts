import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test';
import db from '../../db/knex.js';
import { call, register, startApp, stopApp, type Account, type Body } from '../search/search-fixtures.js';
import { registerPassPurpose } from '../passes/payment-handler.js';
import { registerPurpose } from './port.js';
import { paymentsPrivacyHook } from './privacy.js';
import { runInvariantChecks, reconcileStatement } from './reconcile.js';
import { setPaymentsProvider, sweepPendingCharges, handlePaymentCallback } from './service.js';
import { postCallback, TEST_CALLBACK_SECRET, useFakeProvider } from './test-helpers.js';

beforeAll(startApp);
afterAll(async () => {
  setPaymentsProvider(null);
  await stopApp();
});

let fake: ReturnType<typeof useFakeProvider>;
let admin: Account;
let n = 0;
const phone = (): string => `07${String(10_000_000 + (n += 1)).padStart(8, '0')}`;

async function login(email: string): Promise<Account> {
  const res = await call('POST', '/auth/login', null, { email, password: 'password' });
  return { id: res.body.data.user.id, token: res.body.data.tokens.accessToken };
}
let userSeq = 0;
const newUser = () => register(`p1pay-${Date.now()}-${(userSeq += 1)}@example.com`, 'client');

const backdate = (chargeId: string, seconds: number) =>
  db.raw(`UPDATE payment_charges SET created_at = now() - make_interval(secs => ?::int), last_queried_at = NULL WHERE id = ?`, [seconds, chargeId]);
const charge = (id: string) => db('payment_charges').where({ id }).first();
const passesOf = (userId: string) => db('passes').where({ user_id: userId });
const eventsOf = (chargeId: string) => db('payment_events').where({ charge_id: chargeId }).orderBy('created_at').orderBy('id');
const notifications = (userId: string, code: string) => db('notifications').where({ user_id: userId, event_code: code });

/** Buys a pass and returns the pending charge with its checkout id. */
async function buy(user: Account, msisdn = phone()) {
  const res = await call('POST', '/passes/purchase', user.token, { msisdn });
  expect(res.status).toBe(202);
  const chargeId = res.body.data.chargeId as string;
  const checkout = (await charge(chargeId)).checkout_request_id as string;
  return { chargeId, checkout };
}

beforeAll(async () => {
  admin = await login('admin@khunt.local');
});
beforeEach(() => {
  fake = useFakeProvider();
  registerPassPurpose();
});

describe('payments and the pass, with the fake provider (PostgreSQL integration)', () => {
  it('happy path: push, callback, pass active, receipt notification, events', async () => {
    const user = await newUser();
    const { chargeId, checkout } = await buy(user, '0712345678');
    expect(fake.pushes).toHaveLength(1);
    expect(fake.pushes[0]).toMatchObject({ amountKes: 200, msisdn: '+254712345678' });
    expect(fake.pushes[0]!.accountRef.length).toBeLessThanOrEqual(12);

    const pending = await call('GET', '/me/pass', user.token);
    expect(pending.body.data).toMatchObject({ active: false, pendingCharge: { id: chargeId }, canPurchase: false });

    const cb = await postCallback(fake.complete(checkout, 'success'));
    expect(cb).toEqual({ status: 200, body: { ResultCode: 0, ResultDesc: 'Accepted' } });

    const row = await charge(chargeId);
    expect(row).toMatchObject({ status: 'succeeded', amount_kes: 200 });
    expect(row.mpesa_receipt).toMatch(/^FAKE/);
    const passes = await passesOf(user.id);
    expect(passes).toHaveLength(1);
    expect(passes[0]!.charge_id).toBe(chargeId);
    expect(new Date(passes[0]!.expires_at).getTime() - new Date(passes[0]!.starts_at).getTime()).toBe(14 * 86_400_000);

    const mine = await call('GET', '/me/pass', user.token);
    expect(mine.body.data).toMatchObject({ active: true, pendingCharge: null, price: { amountKes: 200, durationDays: 14 } });
    expect(await notifications(user.id, 'N-20')).toHaveLength(1);
    expect((await eventsOf(chargeId)).map((e) => e.outcome)).toEqual(['applied', 'applied']); // initiate, callback
    // the payer's phone is masked in the events
    expect(JSON.stringify(await eventsOf(chargeId))).not.toContain('254712345678');

    const view = await call('GET', `/payments/charges/${chargeId}`, user.token);
    expect(view.body.data).toMatchObject({ id: chargeId, status: 'succeeded', amountKes: 200 });
    expect((await call('GET', `/payments/charges/${chargeId}`, (await newUser()).token)).status).toBe(404);
  });

  it('replay: the same callback twice runs onSucceeded once', async () => {
    const user = await newUser();
    const { chargeId, checkout } = await buy(user);
    const body = fake.complete(checkout, 'success');
    await postCallback(body);
    await postCallback(body);
    await Promise.all([postCallback(body), postCallback(body)]);
    expect(await passesOf(user.id)).toHaveLength(1);
    expect(await notifications(user.id, 'N-20')).toHaveLength(1);
    const outcomes = (await eventsOf(chargeId)).map((e) => e.outcome);
    expect(outcomes.filter((o) => o === 'applied')).toHaveLength(2); // initiate + first callback
    expect(outcomes.filter((o) => o === 'duplicate')).toHaveLength(3);
  });

  it('wrong amount: stays pending, event amount_mismatch, Admins told (N-24)', async () => {
    const user = await newUser();
    const { chargeId, checkout } = await buy(user);
    await postCallback(fake.complete(checkout, 'success', { amount: 1 }));
    expect((await charge(chargeId)).status).toBe('pending');
    expect((await eventsOf(chargeId)).map((e) => e.outcome)).toContain('amount_mismatch');
    expect(await passesOf(user.id)).toHaveLength(0);
    expect((await notifications(admin.id, 'N-24')).some((r) => r.payload.kind === 'amount_mismatch')).toBe(true);
  });

  it('unknown checkout id: logged, answered 200, nothing changes; forged secret is a 404', async () => {
    const user = await newUser();
    const { checkout } = await buy(user);
    const body = JSON.parse(JSON.stringify(fake.complete(checkout, 'success')));
    body.Body.stkCallback.CheckoutRequestID = 'ws_CO_UNKNOWN';
    expect((await postCallback(body)).status).toBe(200);
    expect(await db('payment_events').where({ checkout_request_id: 'ws_CO_UNKNOWN', outcome: 'unknown_charge' }).first()).toBeTruthy();
    expect(await passesOf(user.id)).toHaveLength(0);
    expect((await postCallback(body, 'wrong-secret')).status).toBe(404);
    expect((await postCallback({ nonsense: true })).status).toBe(200); // malformed: logged, not an error
  });

  it('an IP allowlist, when set, refuses other addresses', async () => {
    process.env.MPESA_CALLBACK_IP_ALLOWLIST = '196.201.214.200';
    const res = await postCallback({});
    expect(res.status).toBe(403);
    delete process.env.MPESA_CALLBACK_IP_ALLOWLIST;
  });

  it('a failed result (cancelled) fails the charge, tells the payer (N-22) and grants nothing', async () => {
    const user = await newUser();
    const { chargeId, checkout } = await buy(user);
    await postCallback(fake.complete(checkout, 'cancelled'));
    expect(await charge(chargeId)).toMatchObject({ status: 'failed', failure_code: 'cancelled' });
    expect(await passesOf(user.id)).toHaveLength(0);
    expect(await notifications(user.id, 'N-22')).toHaveLength(1);
    expect((await call('GET', `/payments/charges/${chargeId}`, user.token)).body.data).toMatchObject({ status: 'failed', failureCode: 'cancelled' });
    // the user may try again
    expect((await call('POST', '/passes/purchase', user.token, { msisdn: phone() })).status).toBe(202);
  });

  it('a callback the STK query does not confirm does not settle; the sweeper settles it later', async () => {
    const user = await newUser();
    const { chargeId, checkout } = await buy(user);
    await postCallback(fake.complete(checkout, 'success', { queryAgrees: false }));
    expect((await charge(chargeId)).status).toBe('pending');
    expect((await eventsOf(chargeId)).map((e) => e.outcome)).toContain('verify_failed');
    fake.setQuery(checkout, 'success');
    await backdate(chargeId, 90);
    const result = await sweepPendingCharges();
    expect(result.settled).toBeGreaterThanOrEqual(1);
    expect((await charge(chargeId)).status).toBe('succeeded');
    expect(await passesOf(user.id)).toHaveLength(1);
  });

  it('lost callback: the settle job finds the result by STK query (receipt stays empty)', async () => {
    const user = await newUser();
    const { chargeId, checkout } = await buy(user);
    fake.setQuery(checkout, 'success');
    await sweepPendingCharges(); // too young (under 60 s): untouched
    expect((await charge(chargeId)).status).toBe('pending');
    await backdate(chargeId, 90);
    await sweepPendingCharges();
    const row = await charge(chargeId);
    expect(row).toMatchObject({ status: 'succeeded', mpesa_receipt: null });
    expect(row.query_count).toBeGreaterThanOrEqual(1);
    expect(await passesOf(user.id)).toHaveLength(1);
  });

  it('expiry, then a late success still settles (late_success)', async () => {
    const user = await newUser();
    const { chargeId, checkout } = await buy(user);
    await backdate(chargeId, 700); // past the 600 s default TTL
    const swept = await sweepPendingCharges();
    expect(swept.expired).toBeGreaterThanOrEqual(1);
    expect((await charge(chargeId)).status).toBe('expired');
    expect(await passesOf(user.id)).toHaveLength(0);
    await postCallback(fake.complete(checkout, 'success'));
    expect((await charge(chargeId)).status).toBe('succeeded');
    expect((await eventsOf(chargeId)).map((e) => e.outcome)).toContain('late_success');
    expect(await passesOf(user.id)).toHaveLength(1);
  });

  it('a handler that throws rolls everything back; the charge stays pending and the retry settles it', async () => {
    const user = await newUser();
    const { chargeId, checkout } = await buy(user);
    registerPurpose('pass', { onSucceeded: async () => { throw new Error('boom'); } });
    const body = fake.complete(checkout, 'success');
    const originalError = console.error;
    console.error = () => undefined;
    expect((await postCallback(body)).status).toBe(200); // Safaricom is still answered; the job retries
    console.error = originalError;
    expect((await charge(chargeId)).status).toBe('pending');
    expect(await passesOf(user.id)).toHaveLength(0);
    registerPassPurpose();
    await backdate(chargeId, 90);
    await sweepPendingCharges();
    expect((await charge(chargeId)).status).toBe('succeeded');
    expect(await passesOf(user.id)).toHaveLength(1);
  });

  it('two concurrent purchases make one pending charge and one push', async () => {
    const user = await newUser();
    const [a, b] = await Promise.all([call('POST', '/passes/purchase', user.token, { msisdn: phone() }), call('POST', '/passes/purchase', user.token, { msisdn: phone() })]);
    expect([a.status, b.status]).toEqual([202, 202]);
    expect(a.body.data.chargeId).toBe(b.body.data.chargeId);
    expect(await db('payment_charges').where({ user_id: user.id, status: 'pending' })).toHaveLength(1);
    expect(fake.pushes).toHaveLength(1);
  });

  it('a receipt already used by another charge is rejected', async () => {
    const [u1, u2] = [await newUser(), await newUser()];
    const first = await buy(u1);
    const second = await buy(u2);
    const body1 = fake.complete(first.checkout, 'success');
    await postCallback(body1);
    const body2 = JSON.parse(JSON.stringify(fake.complete(second.checkout, 'success')));
    const receipt = (await charge(first.chargeId)).mpesa_receipt;
    for (const item of body2.Body.stkCallback.CallbackMetadata.Item) if (item.Name === 'MpesaReceiptNumber') item.Value = receipt;
    await postCallback(body2);
    expect((await charge(second.chargeId)).status).toBe('pending');
    expect((await eventsOf(second.chargeId)).map((e) => e.outcome)).toContain('rejected');
    expect(await passesOf(u2.id)).toHaveLength(0);
  });

  it('the provider refusing the push fails the charge with 502; a timeout leaves it pending until the grace period passes', async () => {
    const user = await newUser();
    fake.failNext('reject');
    const refused = await call('POST', '/passes/purchase', user.token, { msisdn: phone() });
    expect(refused.status).toBe(502);
    expect(refused.body.code).toBe('PAYMENT_PROVIDER_ERROR');
    expect(await db('payment_charges').where({ user_id: user.id, failure_code: 'provider_rejected', status: 'failed' })).toHaveLength(1);

    fake.failNext('timeout');
    const unsure = await call('POST', '/passes/purchase', user.token, { msisdn: phone() });
    expect(unsure.status).toBe(202);
    const id = unsure.body.data.chargeId;
    expect(await charge(id)).toMatchObject({ status: 'pending', checkout_request_id: null });
    await backdate(id, 200);
    await sweepPendingCharges();
    expect(await charge(id)).toMatchObject({ status: 'failed', failure_code: 'initiation_unconfirmed' });
  });

  it('validates the number and the body', async () => {
    const user = await newUser();
    const bad = await call('POST', '/passes/purchase', user.token, { msisdn: '12345' });
    expect(bad.status).toBe(400);
    expect(bad.body.code).toBe('INVALID_MSISDN');
    expect((await call('POST', '/passes/purchase', user.token, { msisdn: phone(), extra: 1 })).status).toBe(400);
    expect((await call('POST', '/passes/purchase', null, { msisdn: phone() })).status).toBe(401);
    for (const ok of ['0712345678', '0112345678', '+254712345678', '254712345678']) {
      const u = await newUser();
      expect((await call('POST', '/passes/purchase', u.token, { msisdn: ok })).status).toBe(202);
    }
  });

  describe('extension rules', () => {
    it('buying again extends from the end of the chain; more than 14 days remaining is refused', async () => {
      const user = await newUser();
      const first = await buy(user);
      await postCallback(fake.complete(first.checkout, 'success')); // 14 days left: may extend
      const mine = await call('GET', '/me/pass', user.token);
      expect(mine.body.data.canPurchase).toBe(true);
      const second = await buy(user);
      await postCallback(fake.complete(second.checkout, 'success'));
      const passes = (await passesOf(user.id)).sort((a, b) => a.starts_at - b.starts_at);
      expect(passes).toHaveLength(2);
      expect(new Date(passes[1]!.starts_at).getTime()).toBe(new Date(passes[0]!.expires_at).getTime()); // chained
      const refused = await call('POST', '/passes/purchase', user.token, { msisdn: phone() });
      expect(refused.status).toBe(409);
      expect(refused.body.code).toBe('PASS_ALREADY_ACTIVE');
      expect((await call('GET', '/me/pass', user.token)).body.data).toMatchObject({ canPurchase: false, extendsTo: null });
    });
  });

  describe('refunds', () => {
    it('a full refund revokes the pass; over-refund is refused; the admin records the payout', async () => {
      const user = await newUser();
      const { chargeId, checkout } = await buy(user);
      await postCallback(fake.complete(checkout, 'success'));

      expect((await call('POST', `/admin/payments/charges/${chargeId}/refunds`, user.token, { amountKes: 50, reason: 'nope' })).status).toBe(403);
      const partial = await call('POST', `/admin/payments/charges/${chargeId}/refunds`, admin.token, { amountKes: 50, reason: 'Goodwill after a bad listing' });
      expect(partial.status).toBe(201);
      expect((await passesOf(user.id))[0]!.revoked_at).toBeNull(); // partial leaves the pass
      const over = await call('POST', `/admin/payments/charges/${chargeId}/refunds`, admin.token, { amountKes: 151, reason: 'too much' });
      expect(over.status).toBe(409);
      expect(over.body.code).toBe('REFUND_EXCEEDS_CHARGE');
      const full = await call('POST', `/admin/payments/charges/${chargeId}/refunds`, admin.token, { amountKes: 150, reason: 'Pass cancelled by request' });
      expect(full.status).toBe(201);
      expect(await passesOf(user.id)).toMatchObject([{ revoked_reason: 'refunded' }]);
      expect(await notifications(user.id, 'N-23')).toHaveLength(2);
      expect((await call('GET', '/me/pass', user.token)).body.data.active).toBe(false);

      const refundId = full.body.data.refundId;
      expect((await call('PATCH', `/admin/payments/refunds/${refundId}`, admin.token, { payoutReference: 'RGH123XYZ' })).status).toBe(200);
      expect((await call('PATCH', `/admin/payments/refunds/${refundId}`, admin.token, { payoutReference: 'RGH123XYZ' })).status).toBe(409);
      expect(await db('payment_refunds').where({ id: refundId }).first()).toMatchObject({ status: 'paid_out', payout_reference: 'RGH123XYZ', paid_out_by: admin.id });
      expect(await db('audit_log').where({ object_id: refundId, action: 'payment.refund_recorded' }).first()).toBeTruthy();
    });

    it('only a successful charge can be refunded', async () => {
      const user = await newUser();
      const { chargeId } = await buy(user);
      const res = await call('POST', `/admin/payments/charges/${chargeId}/refunds`, admin.token, { amountKes: 10, reason: 'still pending' });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('CHARGE_NOT_REFUNDABLE');
    });
  });

  describe('admin API', () => {
    it('lists, shows detail with events, requeries, and sums the ledger; others are refused', async () => {
      const user = await newUser();
      const { chargeId, checkout } = await buy(user);
      expect((await call('GET', '/admin/payments/charges', user.token)).status).toBe(403);
      expect((await call('GET', '/admin/payments/charges', null)).status).toBe(401);

      const list = await call('GET', `/admin/payments/charges?userId=${user.id}&status=pending`, admin.token);
      expect(list.body.data.items.map((i: Body) => i.id)).toEqual([chargeId]);
      expect((await call('GET', '/admin/payments/charges?status=bogus', admin.token)).status).toBe(400);

      fake.setQuery(checkout, 'success');
      const requery = await call('POST', `/admin/payments/charges/${chargeId}/requery`, admin.token);
      expect(requery.body.data.status).toBe('succeeded');

      const detail = await call('GET', `/admin/payments/charges/${chargeId}`, admin.token);
      expect(detail.body.data.charge).toMatchObject({ status: 'succeeded', provider: 'fake' });
      expect(detail.body.data.events.length).toBeGreaterThanOrEqual(2);
      expect(detail.body.data.pass).toMatchObject({ revoked_at: null });

      const summary = await call('GET', '/admin/payments/summary', admin.token);
      const pass = summary.body.data.items.find((i: Body) => i.purpose === 'pass');
      expect(pass.charges.count).toBeGreaterThanOrEqual(1);
      expect(pass.netKes).toBe(pass.charges.totalKes - pass.refunds.totalKes);
    });

    it('grants and revokes a pass by hand, audited', async () => {
      const user = await newUser();
      const bad = await call('POST', '/admin/passes', admin.token, { userId: user.id, days: 0, reason: 'x' });
      expect(bad.status).toBe(400);
      const grant = await call('POST', '/admin/passes', admin.token, { userId: user.id, days: 7, reason: 'Support case 42' });
      expect(grant.status).toBe(201);
      expect((await call('GET', '/me/pass', user.token)).body.data).toMatchObject({ active: true, current: { source: 'admin_grant' } });
      expect((await call('POST', '/admin/passes', user.token, { userId: user.id, days: 7, reason: 'self service' })).status).toBe(403);
      const id = grant.body.data.id;
      expect((await call('POST', `/admin/passes/${id}/revoke`, admin.token, { reason: 'Granted by mistake' })).status).toBe(200);
      expect((await call('POST', `/admin/passes/${id}/revoke`, admin.token, { reason: 'Granted by mistake' })).status).toBe(409);
      expect((await call('GET', '/me/pass', user.token)).body.data.active).toBe(false);
      const list = await call('GET', `/admin/passes?userId=${user.id}&state=revoked`, admin.token);
      expect(list.body.data.items).toHaveLength(1);
      expect(await db('audit_log').whereIn('action', ['pass.granted', 'pass.revoked']).where({ object_id: id })).toHaveLength(2);
    });
  });

  describe('account erasure hook', () => {
    it('refuses while a charge is pending; then revokes the pass and masks the number, keeping the ledger', async () => {
      const user = await newUser();
      const { chargeId, checkout } = await buy(user, '0722000111');
      await expect(paymentsPrivacyHook.precheckErasure!(db, user.id)).rejects.toMatchObject({ status: 409, code: 'PAYMENT_PENDING' });
      await postCallback(fake.complete(checkout, 'success'));
      await paymentsPrivacyHook.precheckErasure!(db, user.id);
      await db.transaction((trx) => paymentsPrivacyHook.erase!(trx, { userId: user.id, actorUserId: user.id }));
      expect(await charge(chargeId)).toMatchObject({ msisdn: 'erased', status: 'succeeded' });
      expect(await passesOf(user.id)).toMatchObject([{ revoked_reason: 'account_erased' }]);
      const exported = (await db.transaction((trx) => paymentsPrivacyHook.exportSection!(trx, user.id))) as Body;
      expect(exported.charges).toHaveLength(1);
      expect(exported.passes).toHaveLength(1);
    });
  });

  describe('reconciliation', () => {
    it('matches a portal statement on receipt, backfills a missing receipt, and lists the three kinds of mismatch', async () => {
      const [a, b, c] = [await newUser(), await newUser(), await newUser()];
      const one = await buy(a, '0733000111');
      await postCallback(fake.complete(one.checkout, 'success')); // has a receipt
      const two = await buy(b, '0733000222');
      fake.setQuery(two.checkout, 'success');
      await backdate(two.chargeId, 90);
      await sweepPendingCharges(); // settled by query: no receipt
      const three = await buy(c, '0733000333');
      await postCallback(fake.complete(three.checkout, 'success'));

      const receiptOne = (await charge(one.chargeId)).mpesa_receipt as string;
      const receiptThree = (await charge(three.chargeId)).mpesa_receipt as string;
      const now = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 19).replace('T', ' ');
      const csv = [
        'Receipt No.,Completion Time,Details,Paid In,Withdrawn,Balance',
        `${receiptOne},${now},Customer Payment from 254733000111 - Jane,200.00,,1000`,
        `QWE999ZZZ,${now},Customer Payment from 2547***000222 - Jo,200.00,,1200`, // receipt we never saw: backfills charge two
        `${receiptThree},${now},Customer Payment from 254733000333 - Kim,"250.00",,1450`, // amount differs
        `NOPE000AA,${now},Customer Payment from 254799999999 - Who,200.00,,1650`, // not in the ledger
        `OUT111,${now},Payment to someone,,500.00,1150`, // debit: ignored
      ].join('\r\n');
      const res = await reconcileStatement(admin.id, csv);
      expect(res.statementRows).toBe(4);
      expect(res.matched).toBe(2);
      expect(res.summary.backfilled).toEqual([{ chargeId: two.chargeId, receipt: 'QWE999ZZZ' }]);
      expect((await charge(two.chargeId)).mpesa_receipt).toBe('QWE999ZZZ');
      expect(res.summary.amountMismatch).toEqual([{ receipt: receiptThree, chargeId: three.chargeId, statementKes: 250, ledgerKes: 200 }]);
      expect(res.summary.missingInLedger).toEqual([{ receipt: 'NOPE000AA', amountKes: 200 }]);
      expect(await db('payment_reconciliation_runs').where({ run_by: admin.id, kind: 'statement' }).count({ n: '*' }).first()).toMatchObject({ n: expect.anything() });

      const http = await call('POST', '/admin/payments/reconciliation', admin.token, { csv });
      expect(http.status).toBe(201);
      expect((await call('POST', '/admin/payments/reconciliation', admin.token, { csv: '' })).status).toBe(400);
      expect((await call('GET', '/admin/payments/reconciliation', admin.token)).body.data.length).toBeGreaterThanOrEqual(2);
    });

    it('the daily invariant check finds a settled pass with no pass row, once per day for the Admins', async () => {
      const user = await newUser();
      const { chargeId, checkout } = await buy(user);
      await postCallback(fake.complete(checkout, 'success'));
      await db.raw('UPDATE passes SET revoked_at = now(), revoked_reason = ? WHERE charge_id = ?', ['t', chargeId]); // still a pass row: not an anomaly
      let report = await runInvariantChecks();
      expect(report.report.succeededPassWithoutPass).not.toContain(chargeId);
      // a succeeded pass charge whose pass row is missing
      const orphan = await db('payment_charges').insert({ user_id: user.id, purpose: 'pass', reference_id: user.id, amount_kes: 200, msisdn: '+254700000001', provider: 'fake', status: 'succeeded', settled_at: db.raw("now() - interval '1 hour'"), mpesa_receipt: 'ORPHAN1' }).returning('id');
      report = await runInvariantChecks();
      expect(report.report.succeededPassWithoutPass).toContain(orphan[0].id);
      expect(report.anomalies).toBeGreaterThan(0);
      await runInvariantChecks();
      const todays = (await db('notifications').where({ user_id: admin.id, event_code: 'N-24' }).whereRaw("payload->>'kind' = 'invariants'")).length;
      expect(todays).toBe(1); // deduplicated for the day
      expect(await db('payment_reconciliation_runs').where({ kind: 'invariants' }).first()).toBeTruthy();
    });
  });

  it('handlePaymentCallback can be driven directly (the development fake does exactly this)', async () => {
    const user = await newUser();
    const { chargeId, checkout } = await buy(user);
    expect(await handlePaymentCallback(fake.complete(checkout, 'success'), { ip: null })).toBe('applied');
    expect((await charge(chargeId)).status).toBe('succeeded');
    expect(TEST_CALLBACK_SECRET.length).toBeGreaterThanOrEqual(32);
  });
});
