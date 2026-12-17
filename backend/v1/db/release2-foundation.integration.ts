import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import db, { closeDb } from './knex.js';
import { mailTestAddress } from '../lib/mail-test-address.js';
import { generateUuidV7 } from '../lib/uuid.js';

// The release 2 foundation schema: the widened notification check, the payments ledger and the passes
// table (migrations 20261219080029 to 090031). Feature behaviour is tested by the areas that own it.

afterAll(async () => {
  await closeDb();
});

let userId: string;

beforeAll(async () => {
  userId = generateUuidV7();
  await db('auth_users').insert({ id: userId, name: 'Foundation', email: mailTestAddress(`foundation-${Date.now()}`), email_verified: true });
});

const run = async (fn: () => PromiseLike<unknown>) => void (await fn());

const charge = (over: Record<string, unknown> = {}) => ({
  user_id: userId,
  purpose: 'pass',
  reference_id: userId,
  amount_kes: 200,
  msisdn: '+254712345678',
  provider: 'fake',
  ...over,
});

describe('ck_notif_event (one widening for every release 2 design)', () => {
  const insert = (code: string) => run(() => db('notifications').insert({ user_id: userId, event_code: code }));

  it.each(['N-01', 'N-14', 'N-20', 'N-33', 'N-53', 'N-70', 'N-99'])('accepts %s', async (code) => {
    await insert(code);
  });

  it.each(['N-100', 'N-5', 'X-20', 'N-2a'])('rejects %s', async (code) => {
    await expect(insert(code)).rejects.toThrow(/ck_notif_event/);
  });
});

describe('payments ledger schema', () => {
  it('allows one pending charge per user, purpose and reference, and more once it settles', async () => {
    const [first] = await db('payment_charges').insert(charge()).returning('id');
    await expect(run(() => db('payment_charges').insert(charge()))).rejects.toThrow(/ux_pc_one_pending/);
    await db('payment_charges')
      .where({ id: first.id })
      .update({ status: 'failed', failure_code: 'cancelled' });
    await db('payment_charges').insert(charge());
  });

  it('refuses a bad amount, a bad msisdn, a failure without a code and a success without settled_at', async () => {
    await expect(run(() => db('payment_charges').insert(charge({ amount_kes: 0 })))).rejects.toThrow(/ck_pc_amount/);
    await expect(run(() => db('payment_charges').insert(charge({ msisdn: '0712345678' })))).rejects.toThrow(/ck_pc_msisdn/);
    await expect(run(() => db('payment_charges').insert(charge({ status: 'failed', reference_id: generateUuidV7() })))).rejects.toThrow(/ck_pc_failed/);
    await expect(run(() => db('payment_charges').insert(charge({ status: 'succeeded', reference_id: generateUuidV7() })))).rejects.toThrow(/ck_pc_succeeded/);
  });

  it('keeps a receipt and a checkout id unique, and the ledger shows +charge and -refund', async () => {
    const ref = generateUuidV7();
    const [row] = await db('payment_charges')
      .insert(charge({ reference_id: ref, status: 'succeeded', settled_at: db.fn.now(), paid_at: db.fn.now(), mpesa_receipt: `R${Date.now()}`, checkout_request_id: `ws_${ref}` }))
      .returning(['id', 'mpesa_receipt']);
    await expect(run(() => db('payment_charges').insert(charge({ reference_id: generateUuidV7(), mpesa_receipt: row.mpesa_receipt })))).rejects.toThrow(/ux_pc_receipt/);
    await db('payment_refunds').insert({ charge_id: row.id, amount_kes: 50, reason: 'goodwill', requested_by: userId });
    const { rows } = await db.raw('SELECT kind, amount_kes FROM v_payment_ledger WHERE charge_id = ? ORDER BY kind', [row.id]);
    expect(rows).toEqual([{ kind: 'charge', amount_kes: 200 }, { kind: 'refund', amount_kes: -50 }]);
  });

  it('payment_events is append-only', async () => {
    const [event] = await db('payment_events').insert({ kind: 'callback', outcome: 'unknown_charge' }).returning('id');
    await expect(run(() => db('payment_events').where({ id: event.id }).update({ outcome: 'applied' }))).rejects.toThrow(/append-only/);
  });
});

describe('passes schema', () => {
  it('seeds the price and length settings', async () => {
    const rows = await db('settings').whereIn('key', ['pass_price_kes', 'pass_duration_days']).orderBy('key').select('key', 'value');
    expect(rows).toEqual([{ key: 'pass_duration_days', value: 14 }, { key: 'pass_price_kes', value: 200 }]);
  });

  it('needs a window, a revocation reason with a revocation, and a granter for an admin grant', async () => {
    const base = { user_id: userId, source: 'admin_grant', granted_by: userId };
    await expect(run(() => db('passes').insert({ ...base, starts_at: db.fn.now(), expires_at: db.raw("now() - interval '1 day'") }))).rejects.toThrow(/ck_passes_window/);
    await expect(run(() => db('passes').insert({ ...base, starts_at: db.fn.now(), expires_at: db.raw("now() + interval '1 day'"), revoked_at: db.fn.now() }))).rejects.toThrow(/ck_passes_revoked/);
    await expect(run(() => db('passes').insert({ user_id: userId, source: 'admin_grant', starts_at: db.fn.now(), expires_at: db.raw("now() + interval '1 day'") }))).rejects.toThrow(/ck_passes_granted/);
  });
});
