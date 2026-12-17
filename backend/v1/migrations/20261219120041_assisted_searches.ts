import type { Knex } from 'knex';
import { addChecks, createdAt, dropTables, fk, oneOf, pk, timestamps, touchUpdatedAt, tstz } from '../db/helpers.js';

// Release 2, design 02 section 2: terms, searches, the agreement snapshot and the charge link. Triggers are in 120046.
export const SEARCH_STATUSES = [
  'draft', 'awaiting_payment', 'paid', 'assigned', 'searching', 'viewings_arranged', 'refund_pending', 'completed', 'refunded', 'cancelled',
];

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('assisted_search_terms', (t) => {
    pk(knex, t);
    t.text('version').notNullable();
    t.integer('price_kes').notNullable();
    t.integer('refund_kes').notNullable();
    t.smallint('max_viewings').notNullable();
    t.smallint('window_days').notNullable();
    t.text('body_en').notNullable();
    t.text('body_sw').notNullable();
    tstz(t, 'effective_at').notNullable().defaultTo(knex.fn.now());
    fk(t, 'published_by', 'auth_users', { optional: true });
    createdAt(knex, t);
    t.unique(['version'], { indexName: 'ux_terms_version' });
    t.index(['published_by'], 'ix_ast_published_by');
    t.index(['effective_at'], 'ix_ast_effective');
  });
  await addChecks(knex, 'assisted_search_terms', {
    ck_ast_amounts: 'price_kes > 0 AND refund_kes > 0 AND refund_kes < price_kes',
    ck_ast_limits: 'max_viewings BETWEEN 1 AND 20 AND window_days BETWEEN 1 AND 60',
    ck_ast_version: 'length(btrim(version)) BETWEEN 1 AND 40',
  });

  await knex.schema.createTable('assisted_searches', (t) => {
    pk(knex, t);
    fk(t, 'client_id', 'auth_users');
    t.text('status').notNullable().defaultTo('draft');
    fk(t, 'area_id', 'areas');
    t.integer('budget_kes').notNullable();
    fk(t, 'space_category_id', 'space_categories');
    t.date('move_in_date').notNullable();
    t.text('notes');
    fk(t, 'agent_id', 'auth_users', { optional: true });
    tstz(t, 'paid_at');
    tstz(t, 'assigned_at');
    tstz(t, 'due_at');
    tstz(t, 'started_at');
    t.text('outcome');
    t.text('outcome_summary');
    tstz(t, 'outcome_at');
    tstz(t, 'closed_at');
    t.integer('refund_kes');
    fk(t, 'refund_id', 'payment_refunds', { optional: true });
    tstz(t, 'refunded_at');
    tstz(t, 'disputed_at');
    t.text('dispute_reason');
    t.text('cancel_reason');
    fk(t, 'cancelled_by', 'auth_users', { optional: true });
    timestamps(knex, t);
    t.index(['client_id'], 'ix_as_client');
    t.index(['agent_id'], 'ix_as_agent');
    t.index(['area_id'], 'ix_as_area');
    t.index(['space_category_id'], 'ix_as_space_category');
    t.index(['cancelled_by'], 'ix_as_cancelled_by');
    t.index(['refund_id'], 'ix_as_refund');
  });
  await addChecks(knex, 'assisted_searches', {
    ck_as_status: oneOf('status', SEARCH_STATUSES),
    ck_as_budget: 'budget_kes BETWEEN 1000 AND 100000000',
    ck_as_notes: 'notes IS NULL OR length(notes) <= 1000',
    ck_as_outcome: `outcome IS NULL OR ${oneOf('outcome', ['found', 'nothing_found'])}`,
    ck_as_assigned: `status IN ('draft', 'awaiting_payment', 'paid', 'cancelled')
      OR (agent_id IS NOT NULL AND assigned_at IS NOT NULL)`,
    ck_as_due: '(assigned_at IS NULL) = (due_at IS NULL)',
    ck_as_refund: '(refund_id IS NULL) = (refund_kes IS NULL) AND (refund_kes IS NULL OR refund_kes > 0)',
    ck_as_cancelled: "status <> 'cancelled' OR (cancel_reason IS NOT NULL AND closed_at IS NOT NULL)",
  });
  await knex.raw(`CREATE UNIQUE INDEX ux_as_one_open_per_client ON assisted_searches (client_id)
                  WHERE status NOT IN ('completed', 'refunded', 'cancelled')`);
  await knex.raw('CREATE INDEX ix_as_queue ON assisted_searches (status, created_at)');
  await knex.raw(`CREATE INDEX ix_as_agent_open ON assisted_searches (agent_id)
                  WHERE status IN ('assigned', 'searching', 'viewings_arranged', 'refund_pending')`);
  await touchUpdatedAt(knex, 'assisted_searches');

  await knex.schema.createTable('assisted_search_agreements', (t) => {
    pk(knex, t);
    fk(t, 'search_id', 'assisted_searches');
    // No FK on purpose: the agreement is a full snapshot of the terms, and a table that is the target of a foreign key cannot be
    // TRUNCATEd through the append-only trigger (Postgres refuses first), which the T2 schema guard requires of assisted_search_terms.
    t.uuid('terms_id').notNullable();
    fk(t, 'client_id', 'auth_users');
    t.text('lang').notNullable();
    fk(t, 'area_id', 'areas');
    t.text('area_name').notNullable();
    t.integer('budget_kes').notNullable();
    fk(t, 'space_category_id', 'space_categories');
    t.date('move_in_date').notNullable();
    t.text('notes');
    t.integer('price_kes').notNullable();
    t.integer('refund_kes').notNullable();
    t.integer('retained_kes').notNullable();
    t.smallint('max_viewings').notNullable();
    t.smallint('window_days').notNullable();
    tstz(t, 'accepted_at').notNullable().defaultTo(knex.fn.now());
    createdAt(knex, t);
    t.unique(['search_id'], { indexName: 'ux_asa_search' });
    t.index(['terms_id'], 'ix_asa_terms');
    t.index(['client_id'], 'ix_asa_client');
    t.index(['area_id'], 'ix_asa_area');
    t.index(['space_category_id'], 'ix_asa_space_category');
  });
  await addChecks(knex, 'assisted_search_agreements', {
    ck_asa_lang: oneOf('lang', ['en', 'sw']),
    ck_asa_money: 'retained_kes = price_kes - refund_kes AND retained_kes > 0',
  });

  // No foreign key on charge_id: the payments module owns payment_charges and a charge can outlive a search row's life.
  await knex.schema.createTable('assisted_search_charges', (t) => {
    pk(knex, t);
    t.uuid('charge_id').notNullable();
    fk(t, 'search_id', 'assisted_searches');
    tstz(t, 'applied_at');
    createdAt(knex, t);
    t.unique(['charge_id'], { indexName: 'ux_asc_charge' });
    t.index(['search_id'], 'ix_asc_search');
  });
  await knex.raw('CREATE INDEX ix_asc_orphans ON assisted_search_charges (created_at) WHERE applied_at IS NULL');
}

export async function down(knex: Knex): Promise<void> {
  await dropTables(knex, ['assisted_search_charges', 'assisted_search_agreements', 'assisted_searches', 'assisted_search_terms']);
}
