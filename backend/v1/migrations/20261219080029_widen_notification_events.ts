import type { Knex } from 'knex';

// Release 2 foundation. The ONE widening of ck_notif_event for every release 2 design: N-01 to N-99
// (the old regex stopped at N-14). Allocation of the codes per area is in
// Documentation/architecture/release2/00-reconciliation.md. No other migration may touch this check.
export async function up(knex: Knex): Promise<void> {
  await knex.raw('ALTER TABLE notifications DROP CONSTRAINT ck_notif_event');
  await knex.raw(`ALTER TABLE notifications ADD CONSTRAINT ck_notif_event CHECK (event_code ~ '^N-[0-9]{2}$')`);
}

// Restores the release 1 range. Refuses while a row with a newer code exists: those rows cannot be
// deleted here, and silently keeping them would leave the old check unable to validate.
export async function down(knex: Knex): Promise<void> {
  const { rows } = await knex.raw(`SELECT count(*)::int AS n FROM notifications WHERE event_code !~ '^N-(0[1-9]|1[0-4])$'`);
  if (rows[0].n > 0) throw new Error('Cannot restore ck_notif_event: notifications with release 2 event codes exist.');
  await knex.raw('ALTER TABLE notifications DROP CONSTRAINT ck_notif_event');
  await knex.raw(`ALTER TABLE notifications ADD CONSTRAINT ck_notif_event CHECK (event_code ~ '^N-(0[1-9]|1[0-4])$')`);
}
