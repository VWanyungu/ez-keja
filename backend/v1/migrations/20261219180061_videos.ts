import type { Knex } from 'knex';
import { addChecks, fk, oneOf, pk, timestamps, touchUpdatedAt, tstz } from '../db/helpers.js';

// Release 2, design 04 section 2.2: video tours of a building or one of its units. Not an extension of
// `photos` (cover and category rules, composite FK to public files); a video has a lifecycle.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('videos', (t) => {
    pk(knex, t);
    fk(t, 'building_id', 'buildings');
    fk(t, 'space_type_id', 'space_types', { optional: true });
    t.text('title');
    t.text('status').notNullable().defaultTo('uploading');
    t.text('fail_reason');
    t.text('source_key').notNullable();
    fk(t, 'source_file_id', 'files', { optional: true });
    fk(t, 'file_id', 'files', { optional: true });
    fk(t, 'poster_file_id', 'files', { optional: true });
    t.specificType('duration_seconds', 'smallint');
    t.integer('width_px');
    t.integer('height_px');
    tstz(t, 'recorded_at');
    t.specificType('sort_order', 'smallint').notNullable().defaultTo(0);
    // The processing job gives up on a video that keeps crashing it.
    t.specificType('attempts', 'smallint').notNullable().defaultTo(0);
    tstz(t, 'consent_confirmed_at').notNullable();
    fk(t, 'uploaded_by', 'auth_users');
    tstz(t, 'removed_at');
    fk(t, 'removed_by', 'auth_users', { optional: true });
    t.text('removed_reason');
    timestamps(knex, t);
    t.index(['building_id', 'status'], 'ix_videos_building_status');
    t.index(['space_type_id'], 'ix_videos_space_type');
    t.index(['source_file_id'], 'ix_videos_source_file');
    t.index(['file_id'], 'ix_videos_file');
    t.index(['poster_file_id'], 'ix_videos_poster_file');
    t.index(['uploaded_by'], 'ix_videos_uploaded_by');
    t.index(['removed_by'], 'ix_videos_removed_by');
  });
  await addChecks(knex, 'videos', {
    ck_videos_status: oneOf('status', ['uploading', 'processing', 'ready', 'failed', 'removed']),
    ck_videos_title: 'title IS NULL OR char_length(title) BETWEEN 1 AND 80',
    ck_videos_duration: 'duration_seconds IS NULL OR duration_seconds > 0',
    ck_videos_ready: "status <> 'ready' OR (file_id IS NOT NULL AND duration_seconds IS NOT NULL)",
    ck_videos_failed: "(status = 'failed') = (fail_reason IS NOT NULL)",
    ck_videos_removed: "(status = 'removed') = (removed_at IS NOT NULL)",
  });
  await touchUpdatedAt(knex, 'videos');
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('videos');
}
