import type { Knex } from 'knex';
import { addChecks, oneOf } from '../db/helpers.js';

// Listers are onboarded by an admin (no self-registration): an invite now carries the kind of account to
// create. Existing invites were all for admins, hence the default. `caretaker` is the agent role with
// profiles.agent_type = 'caretaker'; the accept flow maps it.
export async function up(knex: Knex): Promise<void> {
  await knex.raw(`ALTER TABLE admin_invites ADD COLUMN role text NOT NULL DEFAULT 'admin'`);
  await addChecks(knex, 'admin_invites', {
    ck_admin_invites_role: oneOf('role', ['landlord', 'agent', 'caretaker', 'admin']),
  });
  await knex.raw('ALTER TABLE admin_invites ALTER COLUMN role DROP DEFAULT');
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw('ALTER TABLE admin_invites DROP COLUMN role'); // takes the check with it
}
