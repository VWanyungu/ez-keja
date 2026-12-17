import type { Knex } from 'knex';
import { addChecks, createdAt, fk, pk, timestamps, touchUpdatedAt, tstz } from '../db/helpers.js';

// Release 2, design 03 section 2.2: vacancy alerts, the signal outbox and its trigger, the send log.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('vacancy_alerts', (t) => {
    pk(knex, t);
    fk(t, 'user_id', 'auth_users');
    fk(t, 'area_id', 'areas', { optional: true });
    t.decimal('center_lat', 9, 6);
    t.decimal('center_lng', 9, 6);
    t.decimal('radius_km', 5, 2);
    t.decimal('rent_min', 14, 2);
    t.decimal('rent_max', 14, 2);
    fk(t, 'currency_id', 'currencies', { optional: true });
    fk(t, 'category_id', 'space_categories', { optional: true });
    t.boolean('is_active').notNullable().defaultTo(true);
    tstz(t, 'deleted_at');
    timestamps(knex, t);
    t.index(['user_id', 'created_at'], 'ix_va_user');
    t.index(['area_id'], 'ix_va_area');
    t.index(['currency_id'], 'ix_va_currency');
    t.index(['category_id'], 'ix_va_category');
  });
  // A deleted alert may have its location cleared (erasure), so the shape checks apply to live rows only.
  await addChecks(knex, 'vacancy_alerts', {
    ck_va_location: `
      deleted_at IS NOT NULL
      OR (area_id IS NOT NULL AND center_lat IS NULL AND center_lng IS NULL AND radius_km IS NULL)
      OR (area_id IS NULL AND center_lat IS NOT NULL AND center_lng IS NOT NULL AND radius_km IS NOT NULL)`,
    ck_va_center: `
      (center_lat IS NULL OR center_lat BETWEEN -90 AND 90)
      AND (center_lng IS NULL OR center_lng BETWEEN -180 AND 180)
      AND (radius_km IS NULL OR radius_km BETWEEN 0.5 AND 25)`,
    ck_va_rent: `
      (rent_min IS NULL AND rent_max IS NULL OR currency_id IS NOT NULL)
      AND (rent_min IS NULL OR rent_min >= 0)
      AND (rent_max IS NULL OR rent_max >= 0)
      AND (rent_min IS NULL OR rent_max IS NULL OR rent_min <= rent_max)`,
  });
  await knex.raw(`CREATE INDEX ix_va_live_area ON vacancy_alerts (area_id) WHERE is_active AND deleted_at IS NULL`);
  await touchUpdatedAt(knex, 'vacancy_alerts');

  // Outbox: the trigger below writes one row per 0 -> n transition; a cron job dispatches it.
  await knex.schema.createTable('vacancy_signals', (t) => {
    pk(knex, t);
    fk(t, 'space_type_id', 'space_types');
    fk(t, 'building_id', 'buildings');
    // Deliberately no foreign key: availability_events is append-only (T2 expects TRUNCATE to fail with that trigger's
    // message, and a referencing FK would make PostgreSQL refuse earlier with a different one). The id is unique evidence only.
    t.uuid('availability_event_id').notNullable();
    t.integer('new_count').notNullable();
    createdAt(knex, t);
    tstz(t, 'processed_at');
    t.unique(['availability_event_id'], { indexName: 'ux_vsig_event' });
    t.index(['space_type_id'], 'ix_vsig_space_type');
    t.index(['building_id'], 'ix_vsig_building');
  });
  await knex.raw('CREATE INDEX ix_vsig_unprocessed ON vacancy_signals (created_at) WHERE processed_at IS NULL');

  await knex.schema.createTable('vacancy_alert_log', (t) => {
    pk(knex, t);
    fk(t, 'alert_id', 'vacancy_alerts');
    fk(t, 'space_type_id', 'space_types');
    fk(t, 'notification_id', 'notifications', { optional: true });
    createdAt(knex, t);
    t.index(['alert_id', 'space_type_id', 'created_at'], 'ix_val_cooldown');
    t.index(['space_type_id'], 'ix_val_space_type');
    t.index(['notification_id'], 'ix_val_notification');
  });

  // Any `source` counts (maintainer, admin, follow_up, agent_visit, caretaker_report, ...): only the 0 -> n move matters.
  await knex.raw(`
    CREATE FUNCTION enqueue_vacancy_signal() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      INSERT INTO vacancy_signals (space_type_id, building_id, availability_event_id, new_count)
      SELECT NEW.space_type_id, st.building_id, NEW.id, NEW.new_count
        FROM space_types st WHERE st.id = NEW.space_type_id;
      RETURN NULL;
    END $$`);
  await knex.raw(`
    CREATE TRIGGER trg_availability_vacancy_signal AFTER INSERT ON availability_events
    FOR EACH ROW
    WHEN (NEW.event_type IN ('created', 'count_changed', 'restored', 'published')
          AND coalesce(NEW.old_count, 0) = 0 AND NEW.new_count > 0)
    EXECUTE FUNCTION enqueue_vacancy_signal()`);
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw('DROP TRIGGER IF EXISTS trg_availability_vacancy_signal ON availability_events');
  await knex.raw('DROP FUNCTION IF EXISTS enqueue_vacancy_signal()');
  await knex.schema.dropTableIfExists('vacancy_alert_log');
  await knex.schema.dropTableIfExists('vacancy_signals');
  await knex.schema.dropTableIfExists('vacancy_alerts');
}
