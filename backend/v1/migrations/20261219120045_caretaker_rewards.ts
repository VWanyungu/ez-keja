import type { Knex } from 'knex';
import { addChecks, dropTables, fk, oneOf, pk, timestamps, touchUpdatedAt, tstz } from '../db/helpers.js';

// Release 2, design 02 section 2: landlord reward consent and caretaker vacancy reports.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('building_reward_consents', (t) => {
    pk(knex, t);
    fk(t, 'building_id', 'buildings');
    tstz(t, 'agreed_at').notNullable();
    fk(t, 'recorded_by', 'auth_users');
    fk(t, 'evidence_file_id', 'files', { optional: true });
    tstz(t, 'revoked_at');
    fk(t, 'revoked_by', 'auth_users', { optional: true });
    timestamps(knex, t);
    t.index(['building_id'], 'ix_brc_building');
    t.index(['recorded_by'], 'ix_brc_recorded_by');
    t.index(['evidence_file_id'], 'ix_brc_evidence');
    t.index(['revoked_by'], 'ix_brc_revoked_by');
  });
  await addChecks(knex, 'building_reward_consents', {
    ck_brc_revoked: '(revoked_at IS NULL) = (revoked_by IS NULL)',
  });
  await knex.raw('CREATE UNIQUE INDEX ux_brc_active ON building_reward_consents (building_id) WHERE revoked_at IS NULL');
  await touchUpdatedAt(knex, 'building_reward_consents');

  await knex.schema.createTable('caretaker_vacancy_reports', (t) => {
    pk(knex, t);
    fk(t, 'space_type_id', 'space_types');
    fk(t, 'building_id', 'buildings');
    fk(t, 'reporter_id', 'auth_users');
    t.integer('old_count').notNullable();
    t.integer('new_count').notNullable();
    t.text('note');
    t.boolean('reward_eligible').notNullable().defaultTo(false);
    t.text('status').notNullable().defaultTo('submitted');
    fk(t, 'decided_by', 'auth_users', { optional: true });
    tstz(t, 'decided_at');
    t.text('decision_note');
    tstz(t, 'landlord_notified_at');
    timestamps(knex, t);
    t.index(['space_type_id', 'created_at'], 'ix_cvr_space_type');
    t.index(['building_id'], 'ix_cvr_building');
    t.index(['reporter_id', 'created_at'], 'ix_cvr_reporter');
    t.index(['decided_by'], 'ix_cvr_decided_by');
  });
  await addChecks(knex, 'caretaker_vacancy_reports', {
    ck_cvr_status: oneOf('status', ['submitted', 'confirmed', 'rejected']),
    ck_cvr_counts: 'old_count >= 0 AND new_count >= 0',
    ck_cvr_decided: "(status = 'submitted') = (decided_by IS NULL AND decided_at IS NULL)",
    ck_cvr_note: 'note IS NULL OR length(note) <= 500',
  });
  await knex.raw(`CREATE INDEX ix_cvr_queue ON caretaker_vacancy_reports (created_at) WHERE status = 'submitted'`);
  await touchUpdatedAt(knex, 'caretaker_vacancy_reports');
}

export async function down(knex: Knex): Promise<void> {
  await dropTables(knex, ['caretaker_vacancy_reports', 'building_reward_consents']);
}
