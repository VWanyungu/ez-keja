import db from '../../db/knex.js';

/**
 * Public registration makes hunters only, and listers are onboarded by an admin invite. Tests that
 * just need a lister register a hunter and add the role here (granted by the seeded dev admin).
 * The invite flow itself is covered in auth.integration.ts.
 */
export async function grantListerRole(userId: string, role: 'landlord' | 'agent'): Promise<void> {
  const admin = await db('auth_users').where({ email: 'admin@khunt.local' }).first('id');
  await db('user_roles').insert({ user_id: userId, role, granted_by: admin!.id });
  if (role === 'agent') await db('profiles').where({ user_id: userId }).update({ agent_type: 'agent' });
}
