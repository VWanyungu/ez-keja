import type { Knex } from 'knex';
import { addChecks, fk, oneOf, pk, timestamps, touchUpdatedAt } from '../db/helpers.js';

const STATUS = ['draft', 'active', 'paused', 'ended'];

// Release 2, design 03 section 2.4: featured placements, and the money, note and metric columns banners need.
// Billing is offline (BR-026): the system records agreed prices and references only.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('featured_placements', (t) => {
    pk(knex, t);
    fk(t, 'building_id', 'buildings', { optional: true });
    fk(t, 'provider_id', 'service_providers', { optional: true });
    fk(t, 'area_id', 'areas');
    t.date('starts_on');
    t.date('ends_on');
    t.text('status').notNullable().defaultTo('draft');
    t.integer('price_kes_per_month').notNullable().defaultTo(0);
    t.date('free_until');
    t.text('billing_reference');
    t.text('notes');
    t.text('status_reason');
    fk(t, 'created_by', 'auth_users');
    timestamps(knex, t);
    t.index(['building_id'], 'ix_fp_building');
    t.index(['provider_id'], 'ix_fp_provider');
    t.index(['area_id'], 'ix_fp_area');
    t.index(['created_by'], 'ix_fp_created_by');
  });
  await addChecks(knex, 'featured_placements', {
    ck_fp_subject: 'num_nonnulls(building_id, provider_id) = 1',
    ck_fp_status: oneOf('status', STATUS),
    ck_fp_dates: 'starts_on IS NULL OR ends_on IS NULL OR ends_on >= starts_on',
    ck_fp_active_complete: "status NOT IN ('active', 'paused') OR (starts_on IS NOT NULL AND ends_on IS NOT NULL)",
    ck_fp_price: 'price_kes_per_month >= 0',
  });
  await knex.raw(`CREATE INDEX ix_fp_area_active ON featured_placements (area_id, starts_on, ends_on) WHERE status = 'active'`);
  await touchUpdatedAt(knex, 'featured_placements');

  await knex.schema.alterTable('ad_campaigns', (t) => {
    t.integer('monthly_price_kes').notNullable().defaultTo(0);
    t.text('billing_reference');
    t.text('notes');
    t.text('status_reason');
  });
  await addChecks(knex, 'ad_campaigns', { ck_ac_price: 'monthly_price_kes >= 0' });

  await knex.schema.alterTable('banner_slots', (t) => {
    t.integer('list_price_kes').notNullable().defaultTo(0);
  });
  await addChecks(knex, 'banner_slots', { ck_banner_slots_price: 'list_price_kes >= 0' });

  await knex.schema.alterTable('ad_daily_metrics', (t) => {
    fk(t, 'placement_id', 'featured_placements', { optional: true });
    t.index(['placement_id'], 'ix_adm_placement');
  });
  await knex.raw('ALTER TABLE ad_daily_metrics DROP CONSTRAINT ck_adm_subject');
  await knex.raw('ALTER TABLE ad_daily_metrics ADD CONSTRAINT ck_adm_subject CHECK (num_nonnulls(campaign_id, provider_id, placement_id) = 1)');
  await knex.raw(`CREATE UNIQUE INDEX ux_adm_placement_day ON ad_daily_metrics (placement_id, metric_date)
                  WHERE placement_id IS NOT NULL`);
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw('DROP INDEX IF EXISTS ux_adm_placement_day');
  await knex.raw('ALTER TABLE ad_daily_metrics DROP CONSTRAINT ck_adm_subject');
  await knex.raw('ALTER TABLE ad_daily_metrics DROP COLUMN placement_id');
  await knex.raw('ALTER TABLE ad_daily_metrics ADD CONSTRAINT ck_adm_subject CHECK (num_nonnulls(campaign_id, provider_id) = 1)');
  await knex.raw('ALTER TABLE banner_slots DROP CONSTRAINT ck_banner_slots_price');
  await knex.raw('ALTER TABLE banner_slots DROP COLUMN list_price_kes');
  await knex.raw('ALTER TABLE ad_campaigns DROP CONSTRAINT ck_ac_price');
  await knex.raw('ALTER TABLE ad_campaigns DROP COLUMN monthly_price_kes, DROP COLUMN billing_reference, DROP COLUMN notes, DROP COLUMN status_reason');
  await knex.schema.dropTableIfExists('featured_placements');
}
