import type { Knex } from 'knex';
import { addChecks, dropTables, fk, oneOf, pk, timestamps, touchUpdatedAt, tstz } from '../db/helpers.js';

// Release 2, design 02 section 2: weekly verification visits. The time is the server's (no client time, no location).
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('building_visits', (t) => {
    pk(knex, t);
    fk(t, 'building_id', 'buildings');
    fk(t, 'agent_id', 'auth_users');
    tstz(t, 'visited_at').notNullable().defaultTo(knex.fn.now());
    // Monday of the Africa/Nairobi week the visit happened in (no daylight saving, so this is exact).
    t.specificType(
      'visit_week',
      "date GENERATED ALWAYS AS (((visited_at AT TIME ZONE 'Africa/Nairobi')::date - (extract(isodow FROM (visited_at AT TIME ZONE 'Africa/Nairobi'))::int - 1))) STORED",
    );
    fk(t, 'photo_file_id', 'files');
    t.text('note');
    t.smallint('confirmed_types').notNullable();
    t.smallint('changed_types').notNullable();
    t.text('status').notNullable().defaultTo('recorded');
    fk(t, 'rejected_by', 'auth_users', { optional: true });
    tstz(t, 'rejected_at');
    t.text('rejected_reason');
    t.text('spot_result');
    fk(t, 'spot_by', 'auth_users', { optional: true });
    tstz(t, 'spot_at');
    t.text('spot_note');
    timestamps(knex, t);
    t.unique(['photo_file_id'], { indexName: 'ux_visit_photo' });
    t.index(['agent_id', 'visited_at'], 'ix_visit_agent_time');
    t.index(['rejected_by'], 'ix_visit_rejected_by');
    t.index(['spot_by'], 'ix_visit_spot_by');
  });
  await addChecks(knex, 'building_visits', {
    ck_visit_status: oneOf('status', ['recorded', 'rejected']),
    ck_visit_reject: "status <> 'rejected' OR (rejected_by IS NOT NULL AND rejected_at IS NOT NULL AND rejected_reason IS NOT NULL)",
    ck_visit_spot: `spot_result IS NULL
      OR (${oneOf('spot_result', ['ok', 'failed'])} AND spot_by IS NOT NULL AND spot_at IS NOT NULL)`,
    ck_visit_note: 'note IS NULL OR length(note) <= 500',
  });
  // One recorded visit per building and Nairobi week; a rejected visit frees the slot.
  await knex.raw(`CREATE UNIQUE INDEX ux_visit_week ON building_visits (building_id, visit_week) WHERE status = 'recorded'`);
  await knex.raw('CREATE INDEX ix_visit_building_time ON building_visits (building_id, visited_at DESC)');
  await touchUpdatedAt(knex, 'building_visits');

  // Reminders and the coverage report only; any agent may record a visit and is paid for it.
  await knex.schema.createTable('agent_building_assignments', (t) => {
    pk(knex, t);
    fk(t, 'building_id', 'buildings');
    fk(t, 'agent_id', 'auth_users');
    fk(t, 'assigned_by', 'auth_users');
    tstz(t, 'ended_at');
    timestamps(knex, t);
    t.index(['building_id'], 'ix_aba_building');
    t.index(['agent_id'], 'ix_aba_agent');
    t.index(['assigned_by'], 'ix_aba_assigned_by');
  });
  await knex.raw('CREATE UNIQUE INDEX ux_aba_active ON agent_building_assignments (building_id) WHERE ended_at IS NULL');
  await touchUpdatedAt(knex, 'agent_building_assignments');
}

export async function down(knex: Knex): Promise<void> {
  await dropTables(knex, ['agent_building_assignments', 'building_visits']);
}
