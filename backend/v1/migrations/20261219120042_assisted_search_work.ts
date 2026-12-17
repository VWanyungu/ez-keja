import type { Knex } from 'knex';
import { addChecks, createdAt, dropTables, fk, oneOf, pk, timestamps, touchUpdatedAt, tstz } from '../db/helpers.js';

// Release 2, design 02 section 2: candidates, viewings and time entries of an assisted search.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('assisted_search_candidates', (t) => {
    pk(knex, t);
    fk(t, 'search_id', 'assisted_searches');
    t.text('kind').notNullable();
    fk(t, 'space_type_id', 'space_types', { optional: true });
    t.text('title');
    t.text('address_text');
    t.integer('rent_kes');
    t.text('description');
    t.text('landlord_name');
    // Agent and Admin only, never returned to the hunter; cleared when the search closes (privacy policy).
    t.text('landlord_phone');
    tstz(t, 'agent_checked_at');
    t.text('agent_checked_note');
    tstz(t, 'shared_at');
    t.text('landlord_permission').notNullable().defaultTo('not_asked');
    fk(t, 'permission_file_id', 'files', { optional: true });
    fk(t, 'promoted_building_id', 'buildings', { optional: true });
    timestamps(knex, t);
    t.index(['search_id'], 'ix_asc_cand_search');
    t.index(['space_type_id'], 'ix_asc_cand_space_type');
    t.index(['permission_file_id'], 'ix_asc_cand_file');
    t.index(['promoted_building_id'], 'ix_asc_cand_building');
  });
  await addChecks(knex, 'assisted_search_candidates', {
    ck_cand_kind: `(kind = 'listed' AND space_type_id IS NOT NULL)
      OR (kind = 'unlisted' AND space_type_id IS NULL AND title IS NOT NULL AND address_text IS NOT NULL AND rent_kes IS NOT NULL)`,
    ck_cand_kind_value: oneOf('kind', ['listed', 'unlisted']),
    ck_cand_rent: 'rent_kes IS NULL OR rent_kes > 0',
    ck_cand_permission: oneOf('landlord_permission', ['not_asked', 'granted', 'refused']),
    // The agent sees an unlisted unit before the hunter does.
    ck_cand_shared: "shared_at IS NULL OR kind = 'listed' OR (agent_checked_at IS NOT NULL AND agent_checked_at <= shared_at)",
    ck_cand_promote: "promoted_building_id IS NULL OR (landlord_permission = 'granted' AND permission_file_id IS NOT NULL)",
  });
  await knex.raw(`CREATE UNIQUE INDEX ux_cand_listed ON assisted_search_candidates (search_id, space_type_id)
                  WHERE space_type_id IS NOT NULL`);
  await touchUpdatedAt(knex, 'assisted_search_candidates');

  await knex.schema.createTable('assisted_search_viewings', (t) => {
    pk(knex, t);
    fk(t, 'search_id', 'assisted_searches');
    fk(t, 'candidate_id', 'assisted_search_candidates');
    tstz(t, 'scheduled_for').notNullable();
    t.text('status').notNullable().defaultTo('scheduled');
    fk(t, 'arranged_by', 'auth_users');
    timestamps(knex, t);
    t.index(['search_id'], 'ix_asv_search');
    t.index(['candidate_id'], 'ix_asv_candidate');
    t.index(['arranged_by'], 'ix_asv_arranged_by');
  });
  await addChecks(knex, 'assisted_search_viewings', {
    ck_asv_status: oneOf('status', ['scheduled', 'done', 'no_show', 'cancelled_by_hunter', 'cancelled_by_agent']),
  });
  await touchUpdatedAt(knex, 'assisted_search_viewings');

  await knex.schema.createTable('assisted_search_time_entries', (t) => {
    pk(knex, t);
    fk(t, 'search_id', 'assisted_searches');
    fk(t, 'agent_id', 'auth_users');
    t.date('worked_on').notNullable();
    t.integer('minutes').notNullable();
    t.text('note');
    createdAt(knex, t);
    t.index(['search_id'], 'ix_aste_search');
    t.index(['agent_id', 'worked_on'], 'ix_aste_agent_day');
  });
  await addChecks(knex, 'assisted_search_time_entries', {
    ck_aste_minutes: 'minutes BETWEEN 1 AND 600',
    ck_aste_note: 'note IS NULL OR length(note) <= 500',
  });
}

export async function down(knex: Knex): Promise<void> {
  await dropTables(knex, ['assisted_search_time_entries', 'assisted_search_viewings', 'assisted_search_candidates']);
}
