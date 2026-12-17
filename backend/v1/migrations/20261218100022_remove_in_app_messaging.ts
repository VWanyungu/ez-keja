import type { Knex } from 'knex';
import { addChecks, createdAt, fk, oneOf, pk, timestamps, touchUpdatedAt, tstz } from '../db/helpers.js';

// Owner decision of 2026-12-17: no in-app messages between users, and notifications are e-mail only.
//  1. Drops `enquiry_messages` then `enquiries` (nothing else references them: viewing_requests never had an
//     enquiry_id, and no view, function or trigger mentions them; their own triggers go with the tables).
//     The messages are deleted with them: they are free text between users and have no other use.
//  2. Deletes the in-app notifications of the retired events N-05 (new message) and N-06 (reply), with their
//     deliveries, so no stale "open the conversation" mail goes out. The codes stay allowed by ck_notif_event
//     but must not be reused.
//  3. Narrows notification_deliveries.channel to 'email'. Nothing ever wrote 'sms' or 'whatsapp' (the worker
//     only claims e-mail rows), so removing such rows loses nothing that could be sent.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.dropTable('enquiry_messages');
  await knex.schema.dropTable('enquiries');

  await knex.raw(`DELETE FROM notification_deliveries WHERE notification_id IN
                    (SELECT id FROM notifications WHERE event_code IN ('N-05', 'N-06'))`);
  await knex.raw("DELETE FROM notifications WHERE event_code IN ('N-05', 'N-06')");

  await knex.raw("DELETE FROM notification_deliveries WHERE channel <> 'email'");
  await knex.raw('ALTER TABLE notification_deliveries DROP CONSTRAINT ck_deliveries_channel');
  await knex.raw("ALTER TABLE notification_deliveries ADD CONSTRAINT ck_deliveries_channel CHECK (channel = 'email')");
}

// Restores the schema only: the dropped messages and notifications cannot come back.
export async function down(knex: Knex): Promise<void> {
  await knex.raw('ALTER TABLE notification_deliveries DROP CONSTRAINT ck_deliveries_channel');
  await addChecks(knex, 'notification_deliveries', {
    ck_deliveries_channel: oneOf('channel', ['email', 'sms', 'whatsapp']),
  });

  // Copied from 20261125120009_engagement.ts.
  await knex.schema.createTable('enquiries', (t) => {
    pk(knex, t);
    fk(t, 'space_type_id', 'space_types');
    fk(t, 'client_id', 'auth_users');
    t.text('status').notNullable().defaultTo('new');
    t.text('closed_reason');
    tstz(t, 'closed_at');
    tstz(t, 'first_response_at');
    tstz(t, 'last_message_at').notNullable().defaultTo(knex.fn.now());
    timestamps(knex, t);
    t.index(['client_id', 'last_message_at'], 'ix_enq_client_last');
    t.index(['space_type_id', 'status'], 'ix_enq_space_type_status');
  });
  await addChecks(knex, 'enquiries', {
    ck_enq_status: oneOf('status', ['new', 'responded', 'closed']),
    ck_enq_closed_reason: `closed_reason IS NULL OR ${oneOf('closed_reason', [
      'fully_let', 'space_type_removed', 'building_unavailable', 'manual',
    ])}`,
    ck_enq_closed: `
      (status = 'closed' AND closed_at IS NOT NULL AND closed_reason IS NOT NULL)
      OR (status <> 'closed' AND closed_at IS NULL AND closed_reason IS NULL)`,
    ck_enq_responded: "status <> 'responded' OR first_response_at IS NOT NULL",
  });
  await knex.raw(`CREATE UNIQUE INDEX ux_enq_open_thread ON enquiries (client_id, space_type_id)
                  WHERE status <> 'closed'`);
  await touchUpdatedAt(knex, 'enquiries');

  await knex.schema.createTable('enquiry_messages', (t) => {
    pk(knex, t);
    fk(t, 'enquiry_id', 'enquiries');
    fk(t, 'sender_id', 'auth_users');
    t.text('body').notNullable();
    createdAt(knex, t);
    t.index(['enquiry_id', 'created_at', 'id'], 'ix_msg_enquiry_id');
    t.index(['sender_id'], 'ix_msg_sender_id');
  });
  await addChecks(knex, 'enquiry_messages', {
    ck_msg_body_len: 'length(btrim(body)) BETWEEN 1 AND 4000',
  });
}
