import type { Knex } from 'knex';
import { addChecks } from '../db/helpers.js';

// Separate contact name, email, and optional website URL on service_providers so cards can render
// structured contact fields without overloading description.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('service_providers', (t) => {
    t.text('contact_name');
    t.text('email');
    t.text('website_url');
  });

  await addChecks(knex, 'service_providers', {
    ck_sp_contact_name_len: 'contact_name IS NULL OR length(contact_name) BETWEEN 1 AND 120',
    ck_sp_email_len: "email IS NULL OR (length(email) BETWEEN 3 AND 254 AND position('@' in email) > 1)",
    // No "?" in Knex raw SQL because Knex treats "?" as a bind placeholder.
    ck_sp_website_url: "website_url IS NULL OR website_url ~ '^https://|^http://'",
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw('ALTER TABLE service_providers DROP CONSTRAINT IF EXISTS ck_sp_website_url');
  await knex.raw('ALTER TABLE service_providers DROP CONSTRAINT IF EXISTS ck_sp_email_len');
  await knex.raw('ALTER TABLE service_providers DROP CONSTRAINT IF EXISTS ck_sp_contact_name_len');

  await knex.schema.alterTable('service_providers', (t) => {
    t.dropColumn('website_url');
    t.dropColumn('email');
    t.dropColumn('contact_name');
  });
}
