import type { Knex } from 'knex';
import { addChecks, appendOnly, createdAt, dropTables, fk, oneOf, pk, timestamps, touchUpdatedAt, tstz } from '../db/helpers.js';

// Release 2, design 01 section 2: the payments ledger. Money is integer whole KES (Daraja accepts whole
// shillings only). The notification event check is NOT widened here: see 20261219080029.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('payment_charges', (t) => {
    pk(knex, t);
    fk(t, 'user_id', 'auth_users');
    t.text('purpose').notNullable();
    t.uuid('reference_id').notNullable();
    t.integer('amount_kes').notNullable();
    t.text('msisdn').notNullable();
    t.text('provider').notNullable();
    t.text('status').notNullable().defaultTo('pending');
    t.text('merchant_request_id');
    t.text('checkout_request_id');
    t.text('mpesa_receipt');
    t.text('failure_code');
    t.text('failure_desc');
    tstz(t, 'paid_at');
    tstz(t, 'settled_at');
    tstz(t, 'callback_at');
    tstz(t, 'last_queried_at');
    t.integer('query_count').notNullable().defaultTo(0);
    timestamps(knex, t);
    t.index(['user_id', 'created_at', 'id'], 'ix_pc_user_time');
    t.index(['purpose', 'reference_id'], 'ix_pc_purpose_ref');
  });
  await addChecks(knex, 'payment_charges', {
    ck_pc_purpose: oneOf('purpose', ['pass', 'assisted_search']),
    ck_pc_provider: oneOf('provider', ['daraja', 'fake']),
    ck_pc_status: oneOf('status', ['pending', 'succeeded', 'failed', 'expired']),
    ck_pc_amount: 'amount_kes BETWEEN 1 AND 150000',
    // 'erased' is what account erasure leaves behind (the ledger row is kept, the number is not).
    ck_pc_msisdn: "msisdn ~ '^\\+254[17][0-9]{8}$' OR msisdn = 'erased'",
    ck_pc_failed: "status <> 'failed' OR failure_code IS NOT NULL",
    ck_pc_succeeded: "status <> 'succeeded' OR settled_at IS NOT NULL",
  });
  await knex.raw(`CREATE UNIQUE INDEX ux_pc_checkout ON payment_charges (checkout_request_id) WHERE checkout_request_id IS NOT NULL`);
  await knex.raw(`CREATE UNIQUE INDEX ux_pc_receipt ON payment_charges (mpesa_receipt) WHERE mpesa_receipt IS NOT NULL`);
  await knex.raw(`CREATE UNIQUE INDEX ux_pc_one_pending ON payment_charges (user_id, purpose, reference_id) WHERE status = 'pending'`);
  await knex.raw(`CREATE INDEX ix_pc_pending_sweep ON payment_charges (created_at) WHERE status = 'pending'`);
  await touchUpdatedAt(knex, 'payment_charges');

  await knex.schema.createTable('payment_events', (t) => {
    pk(knex, t);
    fk(t, 'charge_id', 'payment_charges', { optional: true });
    t.text('kind').notNullable();
    t.text('checkout_request_id');
    t.integer('result_code');
    t.jsonb('payload').notNullable().defaultTo('{}');
    t.text('outcome').notNullable();
    t.specificType('source_ip', 'inet');
    createdAt(knex, t);
    t.index(['charge_id', 'created_at'], 'ix_pe_charge_time');
    t.index(['checkout_request_id'], 'ix_pe_checkout');
  });
  await addChecks(knex, 'payment_events', {
    ck_pe_kind: oneOf('kind', ['initiate', 'callback', 'query', 'sweep']),
    ck_pe_outcome: oneOf('outcome', [
      'applied', 'duplicate', 'amount_mismatch', 'unknown_charge', 'rejected', 'late_success', 'verify_failed',
    ]),
  });
  await appendOnly(knex, 'payment_events');

  await knex.schema.createTable('payment_refunds', (t) => {
    pk(knex, t);
    fk(t, 'charge_id', 'payment_charges');
    t.integer('amount_kes').notNullable();
    t.text('reason').notNullable();
    t.text('status').notNullable().defaultTo('recorded');
    t.text('payout_reference');
    fk(t, 'requested_by', 'auth_users');
    fk(t, 'paid_out_by', 'auth_users', { optional: true });
    tstz(t, 'paid_out_at');
    timestamps(knex, t);
    t.index(['charge_id'], 'ix_pr_charge');
    t.index(['requested_by'], 'ix_pr_requested_by');
    t.index(['paid_out_by'], 'ix_pr_paid_out_by');
  });
  await addChecks(knex, 'payment_refunds', {
    ck_pr_amount: 'amount_kes > 0',
    ck_pr_reason: 'length(btrim(reason)) BETWEEN 3 AND 500',
    ck_pr_status: oneOf('status', ['recorded', 'paid_out']),
    ck_pr_paid_out: "status <> 'paid_out' OR (payout_reference IS NOT NULL AND paid_out_by IS NOT NULL AND paid_out_at IS NOT NULL)",
  });
  await touchUpdatedAt(knex, 'payment_refunds');

  // The ledger: +charge when settled, -refund when recorded. Admin summary and reconciliation read it.
  await knex.raw(`
    CREATE VIEW v_payment_ledger AS
      SELECT c.id AS entry_id, 'charge'::text AS kind, c.id AS charge_id, c.user_id, c.purpose,
             c.amount_kes AS amount_kes, c.settled_at AS occurred_at
        FROM payment_charges c WHERE c.status = 'succeeded'
      UNION ALL
      SELECT r.id AS entry_id, 'refund'::text AS kind, r.charge_id, c.user_id, c.purpose,
             -r.amount_kes AS amount_kes, r.created_at AS occurred_at
        FROM payment_refunds r JOIN payment_charges c ON c.id = r.charge_id`);
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw('DROP VIEW IF EXISTS v_payment_ledger');
  await dropTables(knex, ['payment_refunds', 'payment_events', 'payment_charges']);
}
