import type { Knex } from 'knex';
import { addChecks, fk, oneOf, pk, timestamps, touchUpdatedAt, tstz } from '../db/helpers.js';

// Release 2, design 03 section 2.1: viewing sessions (windows with slots), the shared walk-in queue, the
// building's "landlord agrees to priority" flag and the queue settings.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('buildings', (t) => {
    t.boolean('viewing_priority_agreed').notNullable().defaultTo(false);
    tstz(t, 'viewing_priority_agreed_at');
  });

  await knex.schema.createTable('viewing_sessions', (t) => {
    pk(knex, t);
    fk(t, 'building_id', 'buildings');
    tstz(t, 'starts_at').notNullable();
    tstz(t, 'ends_at').notNullable();
    t.smallint('slot_minutes').notNullable().defaultTo(15);
    t.smallint('capacity_per_slot').notNullable().defaultTo(2);
    t.boolean('priority_enabled').notNullable().defaultTo(false);
    t.text('status').notNullable().defaultTo('open');
    tstz(t, 'cancelled_at');
    fk(t, 'created_by', 'auth_users');
    timestamps(knex, t);
    t.index(['building_id', 'starts_at'], 'ix_vsess_building_start');
    t.index(['created_by'], 'ix_vsess_created_by');
  });
  await addChecks(knex, 'viewing_sessions', {
    ck_vsess_window: "ends_at > starts_at AND ends_at <= starts_at + interval '8 hours'",
    ck_vsess_slot: 'slot_minutes BETWEEN 5 AND 120',
    ck_vsess_capacity: 'capacity_per_slot BETWEEN 1 AND 10',
    ck_vsess_status: oneOf('status', ['open', 'cancelled']),
    ck_vsess_cancelled: '(status = \'cancelled\') = (cancelled_at IS NOT NULL)',
  });
  await knex.raw(`CREATE INDEX ix_vsess_open ON viewing_sessions (building_id, starts_at) WHERE status = 'open'`);
  await touchUpdatedAt(knex, 'viewing_sessions');

  await knex.schema.alterTable('viewing_requests', (t) => {
    fk(t, 'session_id', 'viewing_sessions', { optional: true });
    tstz(t, 'reminder_sent_at');
    t.index(['session_id'], 'ix_vr_session');
  });
  // One live booking per hunter and session; the booking service also serialises on the session row.
  await knex.raw(`CREATE UNIQUE INDEX ux_vr_session_client ON viewing_requests (session_id, client_id)
                  WHERE session_id IS NOT NULL AND status IN ('requested', 'accepted', 'counter_proposed')`);

  await knex.schema.createTable('viewing_queue_entries', (t) => {
    pk(knex, t);
    fk(t, 'session_id', 'viewing_sessions');
    t.text('kind').notNullable();
    fk(t, 'viewing_request_id', 'viewing_requests', { optional: true });
    t.text('walk_in_label');
    fk(t, 'space_type_id', 'space_types', { optional: true });
    t.text('status').notNullable().defaultTo('waiting');
    tstz(t, 'arrived_at');
    tstz(t, 'called_at');
    tstz(t, 'finished_at');
    fk(t, 'recorded_by', 'auth_users');
    timestamps(knex, t);
    t.unique(['viewing_request_id'], { indexName: 'ux_vqe_request' });
    t.index(['session_id', 'status'], 'ix_vqe_session_status');
    t.index(['space_type_id'], 'ix_vqe_space_type');
    t.index(['recorded_by'], 'ix_vqe_recorded_by');
  });
  await addChecks(knex, 'viewing_queue_entries', {
    ck_vqe_kind: oneOf('kind', ['booking', 'walk_in']),
    ck_vqe_status: oneOf('status', ['waiting', 'called', 'viewed', 'no_show', 'cancelled']),
    ck_vqe_shape: `
      (kind = 'booking' AND viewing_request_id IS NOT NULL AND walk_in_label IS NULL)
      OR (kind = 'walk_in' AND viewing_request_id IS NULL AND walk_in_label IS NOT NULL
          AND length(btrim(walk_in_label)) BETWEEN 1 AND 40 AND arrived_at IS NOT NULL)`,
    ck_vqe_times: `
      (status <> 'called' OR called_at IS NOT NULL)
      AND (status NOT IN ('viewed', 'no_show', 'cancelled') OR finished_at IS NOT NULL)
      AND (status NOT IN ('waiting', 'called') OR finished_at IS NULL)`,
  });
  await touchUpdatedAt(knex, 'viewing_queue_entries');

  await knex('settings')
    .insert([
      { key: 'viewing_arrival_grace_min', value: 15, min_value: 0, max_value: 120, description: 'Minutes either side of a slot in which a booked hunter keeps priority; also the no-show grace (BR6)' },
      { key: 'viewing_noshow_limit', value: 3, min_value: 1, max_value: 20, description: 'No-shows within 30 days that suspend booking (BR6)' },
      { key: 'viewing_noshow_block_days', value: 14, min_value: 1, max_value: 365, description: 'Days booking stays suspended after the no-show limit (BR6)' },
      { key: 'viewing_max_upcoming', value: 3, min_value: 1, max_value: 50, description: 'Upcoming booked viewings one hunter may hold (BR6)' },
      { key: 'viewing_priority_streak', value: 3, min_value: 1, max_value: 20, description: 'Priority calls in a row before one walk-in is called (BR6)' },
    ])
    .onConflict('key')
    .ignore();
}

export async function down(knex: Knex): Promise<void> {
  await knex('settings')
    .whereIn('key', ['viewing_arrival_grace_min', 'viewing_noshow_limit', 'viewing_noshow_block_days', 'viewing_max_upcoming', 'viewing_priority_streak'])
    .del();
  await knex.schema.dropTableIfExists('viewing_queue_entries');
  await knex.raw('DROP INDEX IF EXISTS ux_vr_session_client');
  await knex.schema.alterTable('viewing_requests', (t) => {
    t.dropIndex(['session_id'], 'ix_vr_session');
    t.dropColumn('session_id');
    t.dropColumn('reminder_sent_at');
  });
  await knex.schema.dropTableIfExists('viewing_sessions');
  await knex.schema.alterTable('buildings', (t) => {
    t.dropColumn('viewing_priority_agreed');
    t.dropColumn('viewing_priority_agreed_at');
  });
}
