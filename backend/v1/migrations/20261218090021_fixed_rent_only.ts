import type { Knex } from 'knex';

// Owner decision of 2026-12-17: no "Rent on interest". Every space type has a fixed rent, so the DB now
// enforces it: `rent_amount` is NOT NULL and > 0, and `rent_mode` (which could only ever say 'fixed') is dropped.
export async function up(knex: Knex): Promise<void> {
  const { rows } = await knex.raw(`SELECT count(*)::int AS n FROM space_types WHERE rent_mode = 'on_interest'`);
  const n = (rows[0] as { n: number }).n;
  if (n > 0) {
    throw new Error(
      `Cannot require a fixed rent: ${n} space_types row(s) still have rent_mode = 'on_interest'. ` +
        `Give each a rent_amount above zero (and set rent_mode = 'fixed'), then run the migration again. Nothing was changed.`,
    );
  }

  await knex.raw('DROP INDEX ix_space_types_building_vacant');
  await knex.raw('ALTER TABLE space_types DROP CONSTRAINT ck_space_types_rent');
  await knex.raw('ALTER TABLE space_types DROP CONSTRAINT ck_space_types_rent_mode');
  await knex.raw('ALTER TABLE space_types DROP COLUMN rent_mode');
  await knex.raw('ALTER TABLE space_types ALTER COLUMN rent_amount SET NOT NULL');
  await knex.raw('ALTER TABLE space_types ADD CONSTRAINT ck_space_types_rent CHECK (rent_amount > 0)');
  // Covers the BR-002 "has a Vacant space type" test and the card rent range (QP-01, QP-04).
  await knex.raw(`CREATE INDEX ix_space_types_building_vacant ON space_types (building_id)
                  INCLUDE (category_id, currency_id, rent_amount)
                  WHERE vacant_count > 0 AND removed_at IS NULL`);
}

// Every row is fixed-rent, so 'fixed' is the one value to restore. rent_amount goes back to nullable.
export async function down(knex: Knex): Promise<void> {
  await knex.raw('DROP INDEX ix_space_types_building_vacant');
  await knex.raw('ALTER TABLE space_types DROP CONSTRAINT ck_space_types_rent');
  await knex.raw('ALTER TABLE space_types ALTER COLUMN rent_amount DROP NOT NULL');
  await knex.raw(`ALTER TABLE space_types ADD COLUMN rent_mode text NOT NULL DEFAULT 'fixed'`);
  await knex.raw('ALTER TABLE space_types ALTER COLUMN rent_mode DROP DEFAULT');
  await knex.raw(`ALTER TABLE space_types ADD CONSTRAINT ck_space_types_rent_mode CHECK (rent_mode IN ('fixed', 'on_interest'))`);
  await knex.raw(`
    ALTER TABLE space_types ADD CONSTRAINT ck_space_types_rent CHECK (
      (rent_mode = 'fixed' AND rent_amount IS NOT NULL AND rent_amount > 0)
      OR (rent_mode = 'on_interest' AND rent_amount IS NULL))`);
  await knex.raw(`CREATE INDEX ix_space_types_building_vacant ON space_types (building_id)
                  INCLUDE (category_id, currency_id, rent_mode, rent_amount)
                  WHERE vacant_count > 0 AND removed_at IS NULL`);
}
