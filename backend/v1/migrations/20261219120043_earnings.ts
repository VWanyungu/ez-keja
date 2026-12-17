import type { Knex } from 'knex';
import { addChecks, createdAt, dropTables, fk, oneOf, pk, timestamps, touchUpdatedAt, tstz } from '../db/helpers.js';

// Release 2, design 02 section 2: the earnings ledger (signed, append-only entries; a reversal is a negative row)
// and the recorded payouts (record only: nothing here moves money). Append-only triggers are in 120046.
export const EARNING_KINDS = ['weekly_verification', 'building_approved', 'assisted_search', 'caretaker_vacancy_report', 'adjustment'];

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('earning_entries', (t) => {
    pk(knex, t);
    fk(t, 'user_id', 'auth_users');
    t.text('kind').notNullable();
    t.integer('amount_kes').notNullable();
    t.text('source_type');
    t.uuid('source_id');
    fk(t, 'building_id', 'buildings', { optional: true });
    fk(t, 'reversal_of', 'earning_entries', { optional: true });
    t.text('note');
    fk(t, 'created_by', 'auth_users', { optional: true });
    createdAt(knex, t);
    t.index(['user_id', 'created_at', 'id'], 'ix_ee_user_time');
    t.index(['building_id'], 'ix_ee_building');
    t.index(['created_by'], 'ix_ee_created_by');
  });
  await addChecks(knex, 'earning_entries', {
    ck_ee_kind: oneOf('kind', EARNING_KINDS),
    ck_ee_amount: 'amount_kes <> 0',
    // Earned rows are positive, their reversal negative; only an adjustment may go either way.
    ck_ee_sign: "kind = 'adjustment' OR ((reversal_of IS NULL) = (amount_kes > 0))",
    ck_ee_adjustment_note: "kind <> 'adjustment' OR (note IS NOT NULL AND length(btrim(note)) >= 3)",
    ck_ee_source: "kind = 'adjustment' OR (source_type IS NOT NULL AND source_id IS NOT NULL)",
  });
  // Idempotency: one accrual per (kind, source). Reversals and adjustments are outside it.
  await knex.raw(`CREATE UNIQUE INDEX ux_ee_source ON earning_entries (kind, source_id)
                  WHERE reversal_of IS NULL AND kind <> 'adjustment'`);
  await knex.raw('CREATE INDEX ix_ee_reversal_of ON earning_entries (reversal_of)'); // plain index for the FK (design 7.3)
  await knex.raw('CREATE UNIQUE INDEX ux_ee_reversal_of ON earning_entries (reversal_of) WHERE reversal_of IS NOT NULL');

  await knex.schema.createTable('earning_payouts', (t) => {
    pk(knex, t);
    fk(t, 'user_id', 'auth_users');
    t.integer('amount_kes').notNullable();
    t.text('msisdn').notNullable();
    t.text('mpesa_receipt').notNullable();
    tstz(t, 'paid_at').notNullable();
    t.date('period_from');
    t.date('period_to');
    t.text('note');
    fk(t, 'recorded_by', 'auth_users');
    tstz(t, 'voided_at');
    fk(t, 'voided_by', 'auth_users', { optional: true });
    t.text('void_reason');
    timestamps(knex, t);
    t.unique(['mpesa_receipt'], { indexName: 'ux_ep_receipt' });
    t.index(['user_id', 'created_at', 'id'], 'ix_ep_user_time');
    t.index(['recorded_by'], 'ix_ep_recorded_by');
    t.index(['voided_by'], 'ix_ep_voided_by');
  });
  await addChecks(knex, 'earning_payouts', {
    ck_ep_amount: 'amount_kes > 0',
    // 'erased' is what account erasure leaves behind (the record is kept, the number is not).
    ck_ep_msisdn: "msisdn ~ '^\\+[1-9][0-9]{7,14}$' OR msisdn = 'erased'",
    ck_ep_receipt: 'length(btrim(mpesa_receipt)) BETWEEN 6 AND 30',
    ck_ep_period: 'period_from IS NULL OR period_to IS NULL OR period_from <= period_to',
    ck_ep_void: '(voided_at IS NULL) = (voided_by IS NULL) AND (voided_at IS NULL) = (void_reason IS NULL)',
  });
  await touchUpdatedAt(knex, 'earning_payouts');

  // Balance = earned - reversed - paid (voided payouts do not count). One row per user who has any entry or payout.
  await knex.raw(`
    CREATE VIEW earning_balances_v AS
      WITH e AS (
        SELECT user_id,
               COALESCE(SUM(amount_kes) FILTER (WHERE amount_kes > 0), 0)::int AS earned_kes,
               COALESCE(-SUM(amount_kes) FILTER (WHERE amount_kes < 0), 0)::int AS reversed_kes
          FROM earning_entries GROUP BY user_id),
      p AS (
        SELECT user_id, COALESCE(SUM(amount_kes), 0)::int AS paid_kes
          FROM earning_payouts WHERE voided_at IS NULL GROUP BY user_id)
      SELECT COALESCE(e.user_id, p.user_id) AS user_id,
             COALESCE(e.earned_kes, 0) AS earned_kes,
             COALESCE(e.reversed_kes, 0) AS reversed_kes,
             COALESCE(p.paid_kes, 0) AS paid_kes,
             COALESCE(e.earned_kes, 0) - COALESCE(e.reversed_kes, 0) - COALESCE(p.paid_kes, 0) AS balance_kes
        FROM e FULL OUTER JOIN p ON p.user_id = e.user_id`);
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw('DROP VIEW IF EXISTS earning_balances_v');
  await dropTables(knex, ['earning_payouts', 'earning_entries']);
}
