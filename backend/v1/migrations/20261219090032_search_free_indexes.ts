import type { Knex } from 'knex';

// Release 2, design 01 section 7: the free search mode counts every live space type (no vacancy predicate),
// so its lateral needs an index-only scan that does not depend on vacant_count. The covering columns do not
// include vacant_count or last_confirmed_at, so confirmations still update the row HOT. Plain CREATE INDEX
// (not CONCURRENTLY) is fine at this table size.
export async function up(knex: Knex): Promise<void> {
  await knex.raw(
    `CREATE INDEX ix_space_types_building_live ON space_types (building_id)
       INCLUDE (category_id, currency_id, rent_amount) WHERE removed_at IS NULL`,
  );
  await knex.raw(
    `CREATE INDEX ix_buildings_published_listed ON buildings (published_at DESC, id DESC) WHERE status = 'published'`,
  );
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw('DROP INDEX IF EXISTS ix_buildings_published_listed');
  await knex.raw('DROP INDEX IF EXISTS ix_space_types_building_live');
}
