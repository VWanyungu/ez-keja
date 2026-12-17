import type { Knex } from 'knex';
import db from '../db/knex.js';
import type { Env } from './http-config.js';
import { isPassRequired } from './feature-flags.js';
import { forbidden, unauthorized } from './http-error.js';

export { isPassRequired };

/**
 * House Hunter Pass entitlement (release 2 design 01, section 5). One place answers "may this user see
 * vacancies, contact or book a viewing?". `PASS_REQUIRED` is read on every call and defaults OFF; while
 * it is off everyone is entitled and the product behaves exactly as in release 1.
 *
 * Bypass (design 01 D8): Admin, and role `agent` with `agent_type = 'agent'` (Azkeja agents). A
 * maintainer of a building also bypasses, on that building's pages only (`requireEntitlement` with
 * `buildingId`). Caretakers and landlords get no global bypass.
 */

export type EntitlementFeature = 'vacancies' | 'contact' | 'viewing';

type Conn = Knex | Knex.Transaction;

/** Raw data check, ignoring the switch and the bypass: a non-revoked pass covers now. Feeds `GET /me/pass`. */
export async function hasActivePassRecord(userId: string, conn: Conn = db): Promise<boolean> {
  return Boolean(
    await conn('passes')
      .where({ user_id: userId })
      .whereNull('revoked_at')
      .whereRaw('starts_at <= now() AND now() < expires_at')
      .first('id'),
  );
}

/**
 * Of `userIds`, those entitled to pass-gated features right now: everyone while the switch is off,
 * else Admins, Azkeja agents and holders of an active pass. One query, for jobs (alerts) and lists.
 */
export async function activePassUserIds(
  userIds: readonly string[],
  conn: Conn = db,
  env: Env = process.env,
): Promise<Set<string>> {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return new Set();
  if (!isPassRequired(env)) return new Set(ids);
  const { rows } = (await conn.raw(
    `SELECT u.id::text AS id
       FROM unnest(?::uuid[]) AS u(id)
      WHERE EXISTS (SELECT 1 FROM passes p
                     WHERE p.user_id = u.id AND p.revoked_at IS NULL AND p.starts_at <= now() AND now() < p.expires_at)
         OR EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id AND r.role = 'admin')
         OR EXISTS (SELECT 1 FROM user_roles r JOIN profiles pr ON pr.user_id = r.user_id
                     WHERE r.user_id = u.id AND r.role = 'agent' AND pr.agent_type = 'agent')`,
    [ids],
  )) as { rows: Array<{ id: string }> };
  return new Set(rows.map((r) => r.id));
}

/** Entitled right now? True for everyone while the switch is off. */
export async function hasActivePass(userId: string, conn: Conn = db, env: Env = process.env): Promise<boolean> {
  return (await activePassUserIds([userId], conn, env)).has(userId);
}

export interface RequireEntitlementOptions {
  /** A maintainer of this building passes, for this building only. */
  buildingId?: string;
  conn?: Conn;
  env?: Env;
}

/**
 * Throws unless the caller may use `feature`: nothing while the switch is off; 401 for a guest; 403
 * `PASS_REQUIRED` (data `{ requirement, loggedIn }`) for a logged-in user without a pass. `userId` is
 * `req.auth?.user.id ?? null`.
 */
export async function requireEntitlement(
  userId: string | null,
  feature: EntitlementFeature,
  options: RequireEntitlementOptions = {},
): Promise<void> {
  const { buildingId, conn = db, env = process.env } = options;
  if (!isPassRequired(env)) return;
  if (userId === null) throw unauthorized('Log in to continue.', { code: 'UNAUTHORIZED' });
  if (await hasActivePass(userId, conn, env)) return;
  if (buildingId !== undefined) {
    const maintains = await conn('building_maintainers').where({ building_id: buildingId, user_id: userId }).first('id');
    if (maintains) return;
  }
  throw forbidden('A House Hunter Pass is required.', { code: 'PASS_REQUIRED', data: { requirement: feature, loggedIn: true } });
}
