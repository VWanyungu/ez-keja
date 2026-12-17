import type { Knex } from 'knex';
import db from '../../db/knex.js';
import { lockBuildingRow, lockLiveSpaceTypes, withTx } from '../../db/tx.js';
import { writeAudit } from '../../lib/audit.js';
import { recordEarning, reverseBySource } from '../../lib/earnings.js';
import { badRequest, conflict, notFound } from '../../lib/http-error.js';
import { keysetPage, keysetWhere } from '../../lib/keyset.js';
import type { AuthContext } from '../../middlewares/auth.js';
import { applyVacantCount, type CountActor } from '../availability/service.js';
import type { ListVisitsQuery, VisitInput } from './schemas.js';
import { nairobiWeekStart } from './week.js';

/** `availability_events.source` for a visit. Migration 20261219120040 allows it; the union in availability/service.ts (not ours) predates it. */
const VISIT_SOURCE = 'agent_visit' as unknown as CountActor['source'];

type Row = Record<string, unknown>;

export type VisitState = 'ok' | 'due' | 'overdue';

/** `ok` once a visit is recorded this Nairobi week; `overdue` when the last visit (or the assignment, if none) is `overdueAfterDays` or more days old. */
export function visitState(input: { lastVisitAt: Date | null; assignedAt: Date; now: Date; overdueAfterDays: number }): VisitState {
  const { lastVisitAt, assignedAt, now, overdueAfterDays } = input;
  if (lastVisitAt && nairobiWeekStart(lastVisitAt) === nairobiWeekStart(now)) return 'ok';
  const since = lastVisitAt ?? assignedAt;
  return now.getTime() - since.getTime() >= overdueAfterDays * 86_400_000 ? 'overdue' : 'due';
}

const setting = async (conn: Knex | Knex.Transaction, key: string): Promise<number> =>
  ((await conn('settings').where({ key }).first('value')) as { value: number }).value;

/**
 * A visit is a bulk vacancy confirmation (design 02 D7): every live space type of the building gets its count
 * applied with source `agent_visit`, so freshness, `last_confirmed_at`, reminders and the public "May be outdated" label
 * follow with no change elsewhere. Lock order is the design's: building row, then space types ascending.
 */
export async function recordVisit(auth: AuthContext, buildingId: string, input: VisitInput) {
  return withTx(async (trx) => {
    const building = await lockBuildingRow(trx, buildingId);
    if (building.status !== 'published') throw conflict('Only a published building can be visited.', { code: 'BUILDING_NOT_PUBLISHED' });
    const live = await lockLiveSpaceTypes(trx, buildingId);

    const sent = new Map(input.counts.map((c) => [c.spaceTypeId, c.vacantCount]));
    if (sent.size !== input.counts.length || sent.size !== live.length || live.some((st) => !sent.has(st.id))) {
      throw badRequest('Send a count for every space type of the building, once each.', { code: 'VISIT_COUNTS_INCOMPLETE', data: { expected: live.map((st) => ({ spaceTypeId: st.id, name: st.name })) } });
    }

    const maxAge = await setting(trx, 'visit_photo_max_age_minutes');
    const photo = await trx('files as f')
      .where({ 'f.id': input.photoFileId, 'f.uploaded_by': auth.user.id, 'f.visibility': 'restricted' })
      .whereNull('f.purged_at').whereIn('f.mime_type', ['image/jpeg', 'image/png'])
      .whereRaw('f.created_at > now() - make_interval(mins => ?)', [maxAge])
      .whereNotExists(trx('building_visits as v').whereRaw('v.photo_file_id = f.id').select(trx.raw('1')))
      .first('f.id');
    if (!photo) throw badRequest(`The photo must be your own, unused, and uploaded within the last ${maxAge} minutes.`, { code: 'VISIT_PHOTO_INVALID' });

    const week = nairobiWeekStart(new Date());
    if (await trx('building_visits').where({ building_id: buildingId, status: 'recorded' }).whereRaw('visit_week = ?::date', [week]).first('id')) {
      throw conflict('This building already has a recorded visit this week.', { code: 'VISIT_ALREADY_RECORDED_THIS_WEEK' });
    }

    const changes = [];
    for (const st of live) {
      const change = await applyVacantCount(trx, { id: st.id, building_id: buildingId, vacant_count: st.vacant_count }, sent.get(st.id)!, {
        userId: auth.user.id, actedAsStaff: false, source: VISIT_SOURCE,
      });
      changes.push({ spaceTypeId: st.id, previousCount: change.previousCount, vacantCount: change.vacantCount, eventType: change.eventType });
    }

    const changed = changes.filter((c) => c.eventType === 'count_changed').length;
    const [visit] = (await trx('building_visits')
      .insert({ building_id: buildingId, agent_id: auth.user.id, photo_file_id: input.photoFileId, note: input.note, confirmed_types: changes.length - changed, changed_types: changed })
      .returning(['id', 'visited_at'])) as Array<{ id: string; visited_at: Date }>;
    const earned = await recordEarning(trx, { userId: auth.user.id, kind: 'weekly_verification', sourceType: 'building_visit', sourceId: visit!.id, buildingId });
    return { visit: { id: visit!.id, buildingId, visitedAt: visit!.visited_at, confirmedTypes: changes.length - changed, changedTypes: changed }, earnedKes: earned.amountKes, changes };
  }).catch((err) => {
    // The weekly unique index is the backstop for two visits racing: report it the same way.
    if ((err as { constraint?: string }).constraint === 'ux_visit_week') throw conflict('This building already has a recorded visit this week.', { code: 'VISIT_ALREADY_RECORDED_THIS_WEEK' });
    throw err;
  });
}

/** The agent's assigned buildings with `ok`, `due` or `overdue`. */
export async function dueVisits(auth: AuthContext, now = new Date()) {
  const overdueAfterDays = await setting(db, 'freshness_days');
  const { rows } = (await db.raw(
    `SELECT a.building_id, b.name AS building_name, a.created_at AS assigned_at, lv.visited_at AS last_visit_at
       FROM agent_building_assignments a
       JOIN buildings b ON b.id = a.building_id
       LEFT JOIN LATERAL (SELECT v.visited_at FROM building_visits v WHERE v.building_id = a.building_id AND v.status = 'recorded' ORDER BY v.visited_at DESC LIMIT 1) lv ON true
      WHERE a.agent_id = ? AND a.ended_at IS NULL AND b.status = 'published'
      ORDER BY lv.visited_at NULLS FIRST, b.name`,
    [auth.user.id],
  )) as { rows: Array<{ building_id: string; building_name: string; assigned_at: Date; last_visit_at: Date | null }> };
  return rows.map((r) => ({
    buildingId: r.building_id, buildingName: r.building_name, lastVisitAt: r.last_visit_at,
    state: visitState({ lastVisitAt: r.last_visit_at, assignedAt: r.assigned_at, now, overdueAfterDays }),
  }));
}

const visitDto = (r: Row) => ({
  id: r.id, buildingId: r.building_id, buildingName: r.building_name, agentId: r.agent_id, agentName: r.agent_name ?? null,
  visitedAt: r.visited_at, status: r.status, confirmedTypes: r.confirmed_types, changedTypes: r.changed_types, note: r.note ?? null,
  photoFileId: r.photo_file_id, rejectedReason: r.rejected_reason ?? null, spotResult: r.spot_result ?? null, spotNote: r.spot_note ?? null,
});

const VISIT_SELECT = `SELECT v.*, b.name AS building_name, p.display_name AS agent_name, v.visited_at::text AS cursor_t
                        FROM building_visits v JOIN buildings b ON b.id = v.building_id LEFT JOIN profiles p ON p.user_id = v.agent_id`;

async function listVisits(conds: string[], binds: unknown[], { limit, cursor }: Pick<ListVisitsQuery, 'limit' | 'cursor'>) {
  const where = keysetWhere('v.visited_at', 'v.id', cursor);
  if (where) { conds.push(where[0]); binds.push(...where[1]); }
  const { rows } = (await db.raw(`${VISIT_SELECT} WHERE ${conds.join(' AND ') || 'true'} ORDER BY v.visited_at DESC, v.id DESC LIMIT ?`, [...binds, limit + 1] as never[])) as { rows: Array<Row & { id: string; cursor_t: string }> };
  const page = keysetPage(rows, limit);
  return { items: page.items.map(visitDto), nextCursor: page.nextCursor };
}

export const myVisits = (auth: AuthContext, query: ListVisitsQuery) =>
  listVisits(['v.agent_id = ?'], [auth.user.id], query);

// ---- Admin -------------------------------------------------------------------------------------------------

export const adminListVisits = (query: ListVisitsQuery) => {
  const conds: string[] = [];
  const binds: unknown[] = [];
  if (query.status) { conds.push('v.status = ?'); binds.push(query.status); }
  if (query.buildingId) { conds.push('v.building_id = ?'); binds.push(query.buildingId); }
  return listVisits(conds, binds, query);
};

/** Last visit and days since, per published building, and the share visited in the last 7 days. */
export async function coverage() {
  const { rows } = (await db.raw(
    `SELECT b.id, b.name, lv.visited_at AS last_visit_at, a.agent_id, ap.display_name AS agent_name
       FROM buildings b
       LEFT JOIN LATERAL (SELECT v.visited_at FROM building_visits v WHERE v.building_id = b.id AND v.status = 'recorded' ORDER BY v.visited_at DESC LIMIT 1) lv ON true
       LEFT JOIN agent_building_assignments a ON a.building_id = b.id AND a.ended_at IS NULL
       LEFT JOIN profiles ap ON ap.user_id = a.agent_id
      WHERE b.status = 'published'
      ORDER BY lv.visited_at NULLS FIRST, b.name
      LIMIT 1000`,
  )) as { rows: Array<{ id: string; name: string; last_visit_at: Date | null; agent_id: string | null; agent_name: string | null }> };
  const now = Date.now();
  const buildings = rows.map((r) => ({
    buildingId: r.id, name: r.name, lastVisitAt: r.last_visit_at,
    daysSinceLastVisit: r.last_visit_at ? Math.floor((now - r.last_visit_at.getTime()) / 86_400_000) : null,
    assignedAgent: r.agent_id ? { id: r.agent_id, displayName: r.agent_name } : null,
  }));
  const visited = buildings.filter((b) => b.daysSinceLastVisit !== null && b.daysSinceLastVisit < 7).length;
  return { totalBuildings: buildings.length, visitedLast7Days: visited, percentVisitedLast7Days: buildings.length ? Math.round((visited * 100) / buildings.length) : 0, buildings };
}

/** `spot_check_percent` of the last 30 days' unchecked visits, picked by a hash that is stable within the month so a refresh shows the same sample. */
export async function spotCheckSample() {
  const percent = await setting(db, 'spot_check_percent');
  const { rows } = (await db.raw(
    `${VISIT_SELECT} WHERE v.status = 'recorded' AND v.spot_result IS NULL AND v.visited_at > now() - interval '30 days'
      ORDER BY md5(v.id::text || to_char(now() AT TIME ZONE 'Africa/Nairobi', 'YYYY-MM')), v.id`,
  )) as { rows: Row[] };
  const take = Math.min(rows.length, Math.ceil((rows.length * percent) / 100));
  return { percent, population: rows.length, items: rows.slice(0, take).map(visitDto) };
}

interface VisitRow { id: string; building_id: string; agent_id: string; status: string; spot_result: string | null }

async function lockVisit(trx: Knex.Transaction, id: string): Promise<VisitRow> {
  const v = (await trx('building_visits').where({ id }).forUpdate().first('id', 'building_id', 'agent_id', 'status', 'spot_result')) as VisitRow | undefined;
  if (!v) throw notFound('Visit not found.', { code: 'VISIT_NOT_FOUND' });
  return v;
}

/** Rejecting reverses the KES 50 and frees the week's slot so the agent can visit again. The counts the visit applied stay (the maintainers correct them). */
export async function rejectVisit(auth: AuthContext, id: string, reason: string) {
  return withTx(async (trx) => {
    const v = await lockVisit(trx, id);
    if (v.status === 'rejected') throw conflict('This visit was already rejected.', { code: 'VISIT_ALREADY_REJECTED' });
    await trx('building_visits').where({ id }).update({ status: 'rejected', rejected_by: auth.user.id, rejected_at: trx.fn.now(), rejected_reason: reason });
    const reversal = await reverseBySource(trx, 'weekly_verification', id, { actorUserId: auth.user.id, note: `Visit rejected: ${reason}` });
    await writeAudit(trx, { actorUserId: auth.user.id, actorType: 'staff', action: 'visit.reject', objectType: 'building_visit', objectId: id, buildingId: v.building_id, changes: { reason, reversedKes: reversal ? -reversal.amountKes : 0 } });
    return { id, status: 'rejected' as const, reversedKes: reversal ? -reversal.amountKes : 0 };
  });
}

export async function spotCheck(auth: AuthContext, id: string, input: { result: 'ok' | 'failed'; note: string | null }) {
  return withTx(async (trx) => {
    const v = await lockVisit(trx, id);
    if (v.status === 'rejected') throw conflict('This visit was already rejected.', { code: 'VISIT_ALREADY_REJECTED' });
    if (v.spot_result) throw conflict('A spot check was already recorded for this visit.', { code: 'SPOT_CHECK_ALREADY_RECORDED' });
    await trx('building_visits').where({ id }).update({ spot_result: input.result, spot_by: auth.user.id, spot_at: trx.fn.now(), spot_note: input.note });
    const reversal = input.result === 'failed'
      ? await reverseBySource(trx, 'weekly_verification', id, { actorUserId: auth.user.id, note: `Failed spot check${input.note ? `: ${input.note}` : ''}` })
      : null;
    await writeAudit(trx, { actorUserId: auth.user.id, actorType: 'staff', action: 'visit.spot_check', objectType: 'building_visit', objectId: id, buildingId: v.building_id, changes: { result: input.result, note: input.note, reversedKes: reversal ? -reversal.amountKes : 0 } });
    return { id, spotResult: input.result, reversedKes: reversal ? -reversal.amountKes : 0 };
  });
}

/** The agent who gets the reminders and the "assigned" line in the coverage report; null removes the assignment. */
export async function setVisitAgent(auth: AuthContext, buildingId: string, agentId: string | null) {
  return withTx(async (trx) => {
    if (!(await trx('buildings').where({ id: buildingId }).first('id'))) throw notFound('Building not found.', { code: 'BUILDING_NOT_FOUND' });
    if (agentId) {
      const ok = await trx('profiles as p').join('user_roles as r', 'r.user_id', 'p.user_id')
        .where({ 'p.user_id': agentId, 'p.agent_type': 'agent', 'r.role': 'agent', 'p.account_status': 'active' }).whereNull('p.erased_at').first('p.user_id');
      if (!ok) throw conflict('Only an active agent (not a caretaker) can be assigned to visit a building.', { code: 'AGENT_NOT_ELIGIBLE' });
    }
    const active = (await trx('agent_building_assignments').where({ building_id: buildingId }).whereNull('ended_at').forUpdate().first('id', 'agent_id')) as { id: string; agent_id: string } | undefined;
    if (active?.agent_id === agentId) return { buildingId, agentId };
    if (active) await trx('agent_building_assignments').where({ id: active.id }).update({ ended_at: trx.fn.now() });
    if (agentId) await trx('agent_building_assignments').insert({ building_id: buildingId, agent_id: agentId, assigned_by: auth.user.id });
    await writeAudit(trx, { actorUserId: auth.user.id, actorType: 'staff', action: 'visit_agent.set', objectType: 'building', objectId: buildingId, buildingId, changes: { before: active?.agent_id ?? null, after: agentId } });
    return { buildingId, agentId };
  });
}
