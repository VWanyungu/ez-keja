import type { Knex } from 'knex';

// An agent-managed building names its managing agency as free text instead of linking another lister's
// account. Each existing link becomes that account's display name. Also backfills the designated contact
// (the lister) on buildings that never got one.
export async function up(knex: Knex): Promise<void> {
  await knex.raw('ALTER TABLE buildings ADD COLUMN managing_agency_name text');
  await knex.raw(`
    UPDATE buildings
    SET managing_agency_name = COALESCE((SELECT display_name FROM profiles WHERE user_id = buildings.managing_agent_id), 'Unnamed agency')
    WHERE management_type = 'agent'`);
  await knex.raw('ALTER TABLE buildings DROP CONSTRAINT ck_buildings_management');
  await knex.raw('ALTER TABLE buildings DROP COLUMN managing_agent_id'); // takes ix_buildings_managing_agent_id with it
  await knex.raw(`
    ALTER TABLE buildings ADD CONSTRAINT ck_buildings_management CHECK (
      (management_type = 'agent' AND length(managing_agency_name) BETWEEN 1 AND 150)
      OR (management_type = 'landlord' AND managing_agency_name IS NULL
          AND (landlord_user_id IS NOT NULL OR landlord_name IS NOT NULL)))`);
  await knex.raw(`
    UPDATE buildings b SET contact_user_id = b.lister_id
    WHERE b.contact_user_id IS NULL
      AND EXISTS (SELECT 1 FROM building_maintainers m WHERE m.building_id = b.id AND m.user_id = b.lister_id)`);
}

// The agency name cannot be mapped back to an account, so the lister stands in as the managing agent.
export async function down(knex: Knex): Promise<void> {
  await knex.raw('ALTER TABLE buildings DROP CONSTRAINT ck_buildings_management');
  await knex.raw('ALTER TABLE buildings ADD COLUMN managing_agent_id uuid REFERENCES auth_users (id)');
  await knex.raw(`UPDATE buildings SET managing_agent_id = lister_id WHERE management_type = 'agent'`);
  await knex.raw('ALTER TABLE buildings DROP COLUMN managing_agency_name');
  await knex.raw('CREATE INDEX ix_buildings_managing_agent_id ON buildings (managing_agent_id)');
  await knex.raw(`
    ALTER TABLE buildings ADD CONSTRAINT ck_buildings_management CHECK (
      (management_type = 'agent' AND managing_agent_id IS NOT NULL)
      OR (management_type = 'landlord' AND managing_agent_id IS NULL
          AND (landlord_user_id IS NOT NULL OR landlord_name IS NOT NULL)))`);
}
