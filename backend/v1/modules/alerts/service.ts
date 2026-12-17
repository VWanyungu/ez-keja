import db from '../../db/knex.js';
import { withTx } from '../../db/tx.js';
import { requireEntitlement } from '../../lib/entitlement.js';
import { badRequest, conflict, notFound } from '../../lib/http-error.js';
import type { AuthContext } from '../../middlewares/auth.js';
import { assertCriteria, MAX_LIVE_ALERTS, type AlertCriteria } from './schemas.js';
import { verifyAlertToken } from './token.js';

interface AlertRow {
  id: string;
  area_id: string | null;
  area_name: string | null;
  center_lat: string | null;
  center_lng: string | null;
  radius_km: string | null;
  rent_min: string | null;
  rent_max: string | null;
  currency_id: string | null;
  category_id: string | null;
  is_active: boolean;
  created_at: Date;
}

export interface AlertView extends AlertCriteria {
  id: string;
  areaName: string | null;
  isActive: boolean;
  createdAt: Date;
}

const n = (v: string | null): number | null => (v === null ? null : Number(v));

const toView = (r: AlertRow): AlertView => ({
  id: r.id,
  areaId: r.area_id,
  areaName: r.area_name,
  lat: n(r.center_lat),
  lng: n(r.center_lng),
  radiusKm: n(r.radius_km),
  rentMin: n(r.rent_min),
  rentMax: n(r.rent_max),
  currencyId: r.currency_id,
  categoryId: r.category_id,
  isActive: r.is_active,
  createdAt: r.created_at,
});

const SELECT = `SELECT a.id, a.area_id, ar.name AS area_name, a.center_lat, a.center_lng, a.radius_km, a.rent_min, a.rent_max,
  a.currency_id, a.category_id, a.is_active, a.created_at
  FROM vacancy_alerts a LEFT JOIN areas ar ON ar.id = a.area_id`;

async function assertReferences(c: AlertCriteria): Promise<void> {
  const check = async (table: string, id: string | null, label: string) => {
    if (id && !(await db(table).where({ id, is_active: true }).first('id'))) throw badRequest(`Unknown ${label}.`, { code: 'UNKNOWN_REFERENCE' });
  };
  await check('areas', c.areaId, 'area');
  await check('currencies', c.currencyId, 'currency');
  await check('space_categories', c.categoryId, 'category');
}

const columns = (c: AlertCriteria) => ({
  area_id: c.areaId,
  center_lat: c.lat,
  center_lng: c.lng,
  radius_km: c.radiusKm,
  rent_min: c.rentMin,
  rent_max: c.rentMax,
  currency_id: c.currencyId,
  category_id: c.categoryId,
});

/** BR12: a pass holder creates up to 5 live alerts. Checked under a per-user lock so two requests cannot both pass. */
export async function createAlert(auth: AuthContext, criteria: AlertCriteria): Promise<AlertView> {
  await requireEntitlement(auth.user.id, 'vacancies');
  await assertReferences(criteria);
  return withTx(async (trx) => {
    await trx.raw('SELECT pg_advisory_xact_lock(hashtext(?))', [`alerts:${auth.user.id}`]);
    const live = (await trx('vacancy_alerts').where({ user_id: auth.user.id }).whereNull('deleted_at').count({ n: 'id' }).first()) as { n: string | number };
    if (Number(live.n) >= MAX_LIVE_ALERTS) throw conflict(`You can keep ${MAX_LIVE_ALERTS} alerts. Delete one first.`, { code: 'ALERT_LIMIT' });
    const [row] = (await trx('vacancy_alerts').insert({ user_id: auth.user.id, ...columns(criteria) }).returning('id')) as Array<{ id: string }>;
    return toView(((await trx.raw(`${SELECT} WHERE a.id = ?`, [row!.id])) as { rows: AlertRow[] }).rows[0]!);
  });
}

export async function listAlerts(auth: AuthContext): Promise<AlertView[]> {
  const { rows } = (await db.raw(`${SELECT} WHERE a.user_id = ? AND a.deleted_at IS NULL ORDER BY a.created_at, a.id`, [auth.user.id])) as { rows: AlertRow[] };
  return rows.map(toView);
}

const notMine = () => notFound('Alert not found.', { code: 'ALERT_NOT_FOUND' });

/** Edit and pause need no pass (BR12); switching an alert back on does, or a lapsed pass would be bypassed. */
export async function patchAlert(auth: AuthContext, alertId: string, input: { isActive?: boolean; fields: Partial<AlertCriteria> }): Promise<AlertView> {
  const current = (await listAlerts(auth)).find((a) => a.id === alertId);
  if (!current) throw notMine();
  if (input.isActive === true && !current.isActive) await requireEntitlement(auth.user.id, 'vacancies');
  const merged: AlertCriteria = { ...current, ...input.fields };
  // Sending an area drops the circle and the other way round, so a client can switch kind in one call.
  if (input.fields.areaId) Object.assign(merged, { lat: null, lng: null, radiusKm: null });
  if (input.fields.lat !== undefined || input.fields.lng !== undefined || input.fields.radiusKm !== undefined) {
    if (!('areaId' in input.fields)) merged.areaId = null;
  }
  if (input.fields.rentMin === null && input.fields.rentMax === null && !('currencyId' in input.fields)) merged.currencyId = null;
  assertCriteria(merged);
  await assertReferences(merged);
  await db('vacancy_alerts')
    .where({ id: alertId, user_id: auth.user.id })
    .whereNull('deleted_at')
    .update({ ...columns(merged), ...(input.isActive !== undefined ? { is_active: input.isActive } : {}) });
  return (await listAlerts(auth)).find((a) => a.id === alertId)!;
}

/** Delete is soft: the row stays (the cooldown log points at it) and stops counting toward the limit of 5. */
export async function deleteAlert(auth: AuthContext, alertId: string): Promise<{ id: string }> {
  const rows = await db('vacancy_alerts')
    .where({ id: alertId, user_id: auth.user.id })
    .whereNull('deleted_at')
    .update({ is_active: false, deleted_at: db.fn.now() })
    .returning('id');
  if (rows.length === 0) throw notMine();
  return { id: alertId };
}

/** Public, from the e-mail footer. Idempotent: an alert that is already off, deleted or unknown answers the same. */
export async function unsubscribe(input: { alertId: string; token: string }): Promise<{ unsubscribed: true }> {
  if (!verifyAlertToken(input.alertId, input.token)) {
    throw badRequest('The unsubscribe link is not valid.', { code: 'UNSUBSCRIBE_TOKEN_INVALID' });
  }
  await db('vacancy_alerts').where({ id: input.alertId }).whereNull('deleted_at').update({ is_active: false });
  return { unsubscribed: true };
}
