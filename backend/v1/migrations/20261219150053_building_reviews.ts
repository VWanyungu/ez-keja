import type { Knex } from 'knex';
import { addChecks, fk, oneOf, pk, timestamps, touchUpdatedAt, tstz } from '../db/helpers.js';

const OLD_REASONS = ['unavailable', 'inaccurate', 'suspicious'];
const NEW_REASONS = [...OLD_REASONS, 'abusive', 'fake', 'personal_info'];

// Release 2, design 03 section 2.3: building reviews, and reports that can target a review.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('building_reviews', (t) => {
    pk(knex, t);
    fk(t, 'building_id', 'buildings');
    fk(t, 'author_id', 'auth_users');
    fk(t, 'viewing_request_id', 'viewing_requests');
    t.smallint('rating').notNullable();
    t.text('body');
    t.text('status').notNullable().defaultTo('published');
    t.text('hidden_reason');
    fk(t, 'hidden_by', 'auth_users', { optional: true });
    tstz(t, 'hidden_at');
    tstz(t, 'edited_at');
    timestamps(knex, t);
    t.unique(['building_id', 'author_id'], { indexName: 'ux_br_building_author' });
    t.index(['author_id'], 'ix_br_author');
    t.index(['viewing_request_id'], 'ix_br_viewing');
    t.index(['hidden_by'], 'ix_br_hidden_by');
  });
  await addChecks(knex, 'building_reviews', {
    ck_br_rating: 'rating BETWEEN 1 AND 5',
    ck_br_body: 'body IS NULL OR length(btrim(body)) BETWEEN 10 AND 2000',
    ck_br_status: oneOf('status', ['published', 'hidden', 'withdrawn']),
    ck_br_hidden: `
      (status = 'hidden' AND hidden_reason IS NOT NULL AND hidden_by IS NOT NULL AND hidden_at IS NOT NULL)
      OR (status <> 'hidden' AND hidden_reason IS NULL AND hidden_by IS NULL AND hidden_at IS NULL)`,
  });
  await knex.raw(`CREATE INDEX ix_br_list ON building_reviews (building_id, created_at DESC, id DESC) WHERE status = 'published'`);
  await touchUpdatedAt(knex, 'building_reviews');

  await knex.schema.alterTable('reports', (t) => {
    fk(t, 'review_id', 'building_reviews', { optional: true });
    t.index(['review_id'], 'ix_reports_review_id');
  });
  await knex.raw('ALTER TABLE reports DROP CONSTRAINT ck_reports_target');
  await knex.raw('ALTER TABLE reports ADD CONSTRAINT ck_reports_target CHECK (num_nonnulls(building_id, space_type_id, review_id) = 1)');
  await knex.raw('ALTER TABLE reports DROP CONSTRAINT ck_reports_reason');
  await addChecks(knex, 'reports', { ck_reports_reason: oneOf('reason', NEW_REASONS) });
  await knex.raw(`CREATE UNIQUE INDEX ux_reports_open_review ON reports (client_id, review_id)
                  WHERE status = 'open' AND review_id IS NOT NULL`);
}

// Reports are never deleted, so this refuses while a review report or a new reason exists.
export async function down(knex: Knex): Promise<void> {
  const { rows } = await knex.raw(
    `SELECT count(*)::int AS n FROM reports WHERE review_id IS NOT NULL OR reason NOT IN ('unavailable', 'inaccurate', 'suspicious')`,
  );
  if (rows[0].n > 0) throw new Error('Cannot drop review reports: reports that target a review (or use a new reason) exist.');
  await knex.raw('DROP INDEX IF EXISTS ux_reports_open_review');
  await knex.raw('ALTER TABLE reports DROP CONSTRAINT ck_reports_reason');
  await addChecks(knex, 'reports', { ck_reports_reason: oneOf('reason', OLD_REASONS) });
  await knex.raw('ALTER TABLE reports DROP CONSTRAINT ck_reports_target');
  await knex.raw('ALTER TABLE reports DROP COLUMN review_id');
  await knex.raw('ALTER TABLE reports ADD CONSTRAINT ck_reports_target CHECK (num_nonnulls(building_id, space_type_id) = 1)');
  await knex.schema.dropTableIfExists('building_reviews');
}
