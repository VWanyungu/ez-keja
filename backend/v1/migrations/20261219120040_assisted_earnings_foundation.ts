import type { Knex } from 'knex';
import { addChecks, fk, oneOf, pk, timestamps, touchUpdatedAt } from '../db/helpers.js';

// Release 2, design 02 section 2. The notification check is NOT touched here (widened once by 20261219080029).
const OLD_SOURCES = ['maintainer', 'admin', 'follow_up', 'bulk_confirm', 'import', 'system'];
const NEW_SOURCES = [...OLD_SOURCES, 'agent_visit', 'caretaker_report'];

export async function up(knex: Knex): Promise<void> {
  await knex.raw('ALTER TABLE availability_events DROP CONSTRAINT ck_avail_source');
  await knex.raw(`ALTER TABLE availability_events ADD CONSTRAINT ck_avail_source CHECK (${oneOf('source', NEW_SOURCES)})`);

  // Capacity of the agents (agent_type = 'agent') who work assisted searches; the service checks the type.
  await knex.schema.createTable('assisted_agents', (t) => {
    pk(knex, t);
    fk(t, 'user_id', 'auth_users');
    t.boolean('is_active').notNullable().defaultTo(true);
    t.smallint('max_open').notNullable();
    t.integer('weekly_minutes_cap').notNullable();
    timestamps(knex, t);
    t.unique(['user_id'], { indexName: 'ux_assisted_agents_user' });
  });
  await addChecks(knex, 'assisted_agents', {
    ck_aa_max_open: 'max_open BETWEEN 1 AND 50',
    ck_aa_minutes: 'weekly_minutes_cap BETWEEN 60 AND 6000',
  });
  await touchUpdatedAt(knex, 'assisted_agents');
}

// availability_events is append-only, so rows with the new sources cannot be removed: refuse instead of failing the check.
export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('assisted_agents');
  const { rows } = await knex.raw(`SELECT count(*)::int AS n FROM availability_events WHERE source IN ('agent_visit', 'caretaker_report')`);
  if (rows[0].n > 0) throw new Error('Cannot restore ck_avail_source: availability events from visits or caretaker reports exist.');
  await knex.raw('ALTER TABLE availability_events DROP CONSTRAINT ck_avail_source');
  await knex.raw(`ALTER TABLE availability_events ADD CONSTRAINT ck_avail_source CHECK (${oneOf('source', OLD_SOURCES)})`);
}
