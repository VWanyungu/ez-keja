import type { Knex } from 'knex';
import { addChecks, fk, oneOf, pk, timestamps, touchUpdatedAt, tstz } from '../db/helpers.js';

// Release 2, design 01 section 2 and 5: the House Hunter Pass and its two settings rows.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('passes', (t) => {
    pk(knex, t);
    fk(t, 'user_id', 'auth_users');
    fk(t, 'charge_id', 'payment_charges', { optional: true });
    t.text('source').notNullable();
    tstz(t, 'starts_at').notNullable();
    tstz(t, 'expires_at').notNullable();
    tstz(t, 'revoked_at');
    t.text('revoked_reason');
    fk(t, 'revoked_by', 'auth_users', { optional: true });
    fk(t, 'granted_by', 'auth_users', { optional: true });
    timestamps(knex, t);
    t.unique(['charge_id'], { indexName: 'ux_passes_charge' });
    t.index(['revoked_by'], 'ix_passes_revoked_by');
    t.index(['granted_by'], 'ix_passes_granted_by');
  });
  await addChecks(knex, 'passes', {
    ck_passes_source: oneOf('source', ['payment', 'admin_grant']),
    ck_passes_window: 'expires_at > starts_at',
    ck_passes_charge: "(source = 'payment') = (charge_id IS NOT NULL)",
    ck_passes_granted: "source <> 'admin_grant' OR granted_by IS NOT NULL",
    ck_passes_revoked: '(revoked_at IS NULL) = (revoked_reason IS NULL)',
  });
  await knex.raw('CREATE INDEX ix_passes_user_active ON passes (user_id, expires_at DESC) WHERE revoked_at IS NULL');
  // The FK to user_id is served by ix_passes_user_active only (partial); a plain index keeps the FK policy.
  await knex.raw('CREATE INDEX ix_passes_user ON passes (user_id)');
  await touchUpdatedAt(knex, 'passes');

  await knex('settings')
    .insert([
      { key: 'pass_price_kes', value: 200, min_value: 1, max_value: 150000, description: 'House Hunter Pass price in whole KES (BR-002)' },
      { key: 'pass_duration_days', value: 14, min_value: 1, max_value: 365, description: 'House Hunter Pass length in days (BR-002)' },
    ])
    .onConflict('key')
    .ignore();
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('passes');
  await knex('settings').whereIn('key', ['pass_price_kes', 'pass_duration_days']).del();
}
