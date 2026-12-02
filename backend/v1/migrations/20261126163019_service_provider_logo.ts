import type { Knex } from 'knex';
import { fk } from '../db/helpers.js';

// Optional business logo for service_providers, stored in `files` (public visibility).
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('service_providers', (t) => {
    fk(t, 'logo_file_id', 'files', { optional: true });
    t.index(['logo_file_id'], 'ix_sp_logo_file_id');
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('service_providers', (t) => {
    t.dropIndex(['logo_file_id'], 'ix_sp_logo_file_id');
    t.dropColumn('logo_file_id');
  });
}
