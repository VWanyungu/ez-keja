import type { Knex } from 'knex';
import db from '../db/knex.js';
import type { AuthContext, UserRole } from '../middlewares/auth.js';
import type { Env } from './http-config.js';
import { isPassRequired } from './feature-flags.js';
import { forbidden, unauthorized } from './http-error.js';
import type { EntitlementFeature } from './entitlement.js';

type Conn = Knex | Knex.Transaction;

/**
 * Who is looking (release 2 design 01 section 5), built once per request by middlewares/viewer.ts. Services
 * receive a `Viewer`, never the raw AuthContext, so the gating rules live here and nowhere else.
 *
 * `isStaff` is the global bypass: Admin, and role `agent` with agent type `agent` (Azkeja agents). A maintainer
 * of a building passes for THAT building only (`canSee` with `buildingId`). `passExpiresAt` is set only when it
 * matters: switch on, logged in, not staff, with an active pass.
 */
export interface Viewer {
  userId: string | null;
  loggedIn: boolean;
  roles: UserRole[];
  isStaff: boolean;
  passExpiresAt: Date | null;
  passRequired: boolean;
}

export interface Access {
  vacancies: boolean;
  contact: boolean;
  viewing: boolean;
  lockedReason: null | 'login' | 'pass';
}

/** Unit tests build a viewer without a database. */
export const makeViewer = (over: Partial<Viewer> = {}): Viewer => ({
  userId: null,
  loggedIn: false,
  roles: [],
  isStaff: false,
  passExpiresAt: null,
  passRequired: false,
  ...over,
});

export const isStaffAuth = (auth: Pick<AuthContext, 'roles' | 'profile'>): boolean =>
  auth.roles.includes('admin') || (auth.roles.includes('agent') && auth.profile?.agentType === 'agent');

/** The one database read (active pass), and only when the answer can matter. */
export async function buildViewer(auth: AuthContext | undefined, env: Env = process.env, conn: Conn = db): Promise<Viewer> {
  const passRequired = isPassRequired(env);
  if (!auth) return makeViewer({ passRequired });
  const roles = auth.roles ?? [];
  const isStaff = isStaffAuth({ roles, profile: auth.profile });
  let passExpiresAt: Date | null = null;
  if (passRequired && !isStaff) {
    const row = (await conn('passes')
      .where({ user_id: auth.user.id })
      .whereNull('revoked_at')
      .whereRaw('starts_at <= now() AND now() < expires_at')
      .max({ ends: 'expires_at' })
      .first()) as { ends: Date | null } | undefined;
    passExpiresAt = row?.ends ?? null;
  }
  return { userId: auth.user.id, loggedIn: true, roles, isStaff, passExpiresAt, passRequired };
}

/**
 * Rules: switch off grants everything (release 1 behaviour exactly); else staff or an active pass grants all; else a
 * maintainer of `buildingId` grants all for that building (one EXISTS, only when nothing else grants); else nothing.
 * All three features are granted together today; the parameter keeps call sites honest if that ever splits.
 */
export async function canSee(v: Viewer, _feature: EntitlementFeature, buildingId?: string, conn: Conn = db): Promise<boolean> {
  if (!v.passRequired) return true;
  if (v.isStaff || v.passExpiresAt !== null) return true;
  if (buildingId !== undefined && v.userId !== null) {
    return Boolean(await conn('building_maintainers').where({ building_id: buildingId, user_id: v.userId }).first('id'));
  }
  return false;
}

export async function access(v: Viewer, buildingId?: string, conn: Conn = db): Promise<Access> {
  const entitled = await canSee(v, 'vacancies', buildingId, conn);
  return { vacancies: entitled, contact: entitled, viewing: entitled, lockedReason: entitled ? null : v.loggedIn ? 'pass' : 'login' };
}

/** What a locked viewer is told: 401 for a guest, 403 `PASS_REQUIRED` (data `{ requirement, loggedIn }`) otherwise. */
export const entitlementError = (v: Pick<Viewer, 'loggedIn'>, feature: EntitlementFeature) =>
  v.loggedIn
    ? forbidden('A House Hunter Pass is required.', { code: 'PASS_REQUIRED', data: { requirement: feature, loggedIn: true } })
    : unauthorized('Log in to continue.', { code: 'UNAUTHORIZED' });

export async function requireViewerEntitlement(v: Viewer, feature: EntitlementFeature, buildingId?: string, conn: Conn = db): Promise<void> {
  if (!(await canSee(v, feature, buildingId, conn))) throw entitlementError(v, feature);
}
