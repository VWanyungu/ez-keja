import type { Knex } from 'knex';
import { addChecks, appendOnly, createdAt, fk, pk, tstz } from '../db/helpers.js';

// Release 2, design 01 section 2 and 4: one row per reconciliation run (the daily invariant job, or an Admin
// uploading the M-Pesa portal statement). Append-only (registered in schema-guards.integration.ts).
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('payment_reconciliation_runs', (t) => {
    pk(knex, t);
    fk(t, 'run_by', 'auth_users', { optional: true }); // null = the job
    t.text('kind').notNullable();
    tstz(t, 'period_from');
    tstz(t, 'period_to');
    t.integer('statement_rows').notNullable().defaultTo(0);
    t.integer('matched').notNullable().defaultTo(0);
    t.jsonb('summary').notNullable().defaultTo('{}');
    createdAt(knex, t);
    t.index(['run_by'], 'ix_prr_run_by');
    t.index(['created_at', 'id'], 'ix_prr_time');
  });
  await addChecks(knex, 'payment_reconciliation_runs', {
    ck_prr_kind: "kind IN ('invariants', 'statement')",
    ck_prr_counts: 'statement_rows >= 0 AND matched >= 0 AND matched <= statement_rows',
  });
  await appendOnly(knex, 'payment_reconciliation_runs');
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('payment_reconciliation_runs');
}
