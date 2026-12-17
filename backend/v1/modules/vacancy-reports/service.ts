import type { Knex } from 'knex';
import db from '../../db/knex.js';
import { withTx } from '../../db/tx.js';
import { writeAudit } from '../../lib/audit.js';
import { recordEarning } from '../../lib/earnings.js';
import { assertBuildingEditable } from '../../lib/catalogue.js';
import { conflict, notFound } from '../../lib/http-error.js';
import { keysetPage, keysetWhere } from '../../lib/keyset.js';
import { loadBuildingAccess } from '../../lib/maintainer.js';
import { EVENT_REWARD_LANDLORD, EVENT_VACANCY_REPORT_DECISION, notifyEach } from '../../lib/notify.js';
import type { AuthContext } from '../../middlewares/auth.js';
import { applyVacantCount, lockLiveSpaceType, type CountActor } from '../availability/service.js';
import type { ListReportsQuery } from './schemas.js';

/** `availability_events.source` for a caretaker report (migration 20261219120040 allows it; availability/service.ts's union is older). */
const REPORT_SOURCE = 'caretaker_report' as unknown as CountActor['source'];

type Row = Record<string, unknown>;

const reportDto = (r: Row) => ({
  id: r.id, spaceTypeId: r.space_type_id, spaceTypeName: r.space_type_name, buildingId: r.building_id, buildingName: r.building_name,
  reporterId: r.reporter_id, reporterName: r.reporter_name ?? null, oldCount: r.old_count, newCount: r.new_count, note: r.note ?? null,
  rewardEligible: r.reward_eligible, status: r.status, decidedAt: r.decided_at ?? null, decisionNote: r.decision_note ?? null, createdAt: r.created_at,
});

const SELECT = `SELECT r.*, st.name AS space_type_name, b.name AS building_name, p.display_name AS reporter_name, r.created_at::text AS cursor_t
                  FROM caretaker_vacancy_reports r JOIN space_types st ON st.id = r.space_type_id JOIN buildings b ON b.id = r.building_id
                  LEFT JOIN profiles p ON p.user_id = r.reporter_id`;

async function page(conds: string[], binds: unknown[], { limit, cursor, status }: ListReportsQuery) {
  if (status) { conds.push('r.status = ?'); binds.push(status); }
  const where = keysetWhere('r.created_at', 'r.id', cursor);
  if (where) { conds.push(where[0]); binds.push(...where[1]); }
  const { rows } = (await db.raw(`${SELECT} WHERE ${conds.join(' AND ') || 'true'} ORDER BY r.created_at DESC, r.id DESC LIMIT ?`, [...binds, limit + 1] as never[])) as { rows: Array<Row & { id: string; cursor_t: string }> };
  const p = keysetPage(rows, limit);
  return { items: p.items.map(reportDto), nextCursor: p.nextCursor };
}

export const myReports = (auth: AuthContext, query: ListReportsQuery) => page(['r.reporter_id = ?'], [auth.user.id], query);
export const reviewQueue = (query: ListReportsQuery) => page([], [], { ...query, status: query.status ?? 'submitted' });
export const adminReports = (query: ListReportsQuery) => page([], [], query);

/** A space type earns one reward per `tip_cooldown_days`: true when a confirmed, rewarded report of it already sits inside that window. */
async function rewardedRecently(conn: Knex | Knex.Transaction, spaceTypeId: string, exceptReportId?: string): Promise<boolean> {
  const days = ((await conn('settings').where({ key: 'tip_cooldown_days' }).first('value')) as { value: number }).value;
  const hit = await conn('caretaker_vacancy_reports')
    .where({ space_type_id: spaceTypeId, status: 'confirmed', reward_eligible: true })
    .whereRaw('decided_at > now() - make_interval(days => ?)', [days])
    .modify((q) => { if (exceptReportId) q.whereNot({ id: exceptReportId }); })
    .first('id');
  return Boolean(hit);
}

/**
 * A caretaker reports a space type has vacancies (BR8). The count changes at once, as a maintainer's own change would
 * (source `caretaker_report`); the reward (KES `earn_tip_kes`) waits for an agent to confirm the report is genuine.
 */
export async function submitReport(auth: AuthContext, input: { spaceTypeId: string; vacantCount: number; note: string | null }) {
  const st = (await db('space_types').where({ id: input.spaceTypeId }).first('building_id')) as { building_id: string } | undefined;
  if (!st) throw notFound('Space type not found.', { code: 'SPACE_TYPE_NOT_FOUND' });
  await loadBuildingAccess(auth, st.building_id); // 403 NOT_A_MAINTAINER before any lock is taken
  return withTx(async (trx) => {
    const locked = await lockLiveSpaceType(trx, input.spaceTypeId);
    assertBuildingEditable(await loadBuildingAccess(auth, locked.building_id, trx));
    const eligible = locked.vacant_count === 0 && input.vacantCount > 0 && !(await rewardedRecently(trx, input.spaceTypeId));
    await applyVacantCount(trx, locked, input.vacantCount, { userId: auth.user.id, actedAsStaff: false, source: REPORT_SOURCE });
    const [row] = (await trx('caretaker_vacancy_reports')
      .insert({ space_type_id: input.spaceTypeId, building_id: locked.building_id, reporter_id: auth.user.id, old_count: locked.vacant_count, new_count: input.vacantCount, note: input.note, reward_eligible: eligible })
      .returning(['id', 'status', 'old_count', 'new_count', 'reward_eligible'])) as Array<Row>;
    return { id: row!.id, status: row!.status, oldCount: row!.old_count, newCount: row!.new_count, rewardEligible: row!.reward_eligible };
  });
}

/** An agent confirms or rejects. A genuine, eligible report needs the landlord's recorded consent first (409 `LANDLORD_REWARD_CONSENT_MISSING`, nothing changed, retry after recording it). */
export async function decideReport(auth: AuthContext, id: string, input: { genuine: boolean; note: string | null }) {
  return withTx(async (trx) => {
    const r = (await trx('caretaker_vacancy_reports').where({ id }).forUpdate().first()) as
      | { id: string; space_type_id: string; building_id: string; reporter_id: string; reward_eligible: boolean; status: string }
      | undefined;
    if (!r) throw notFound('Vacancy report not found.', { code: 'REPORT_NOT_FOUND' });
    if (r.status !== 'submitted') throw conflict('This report was already decided.', { code: 'REPORT_ALREADY_DECIDED' });
    const names = (await trx('space_types as st').join('buildings as b', 'b.id', 'st.building_id').where('st.id', r.space_type_id).first('st.name as space_type_name', 'b.name as building_name', 'b.lister_id')) as { space_type_name: string; building_name: string; lister_id: string };
    const ctx = { reportId: id, buildingId: r.building_id, buildingName: names.building_name, spaceTypeName: names.space_type_name };

    if (!input.genuine) {
      await trx('caretaker_vacancy_reports').where({ id }).update({ status: 'rejected', decided_by: auth.user.id, decided_at: trx.fn.now(), decision_note: input.note });
      await notifyEach(trx, [r.reporter_id], EVENT_VACANCY_REPORT_DECISION, { kind: 'report_rejected', ...ctx, reason: input.note });
      return { id, status: 'rejected' as const, rewarded: false };
    }

    const rewarded = r.reward_eligible && !(await rewardedRecently(trx, r.space_type_id, id));
    if (rewarded && !(await trx('building_reward_consents').where({ building_id: r.building_id }).whereNull('revoked_at').first('id'))) {
      throw conflict("Record the landlord's consent to the caretaker reward for this building first.", { code: 'LANDLORD_REWARD_CONSENT_MISSING', data: { buildingId: r.building_id } });
    }
    await trx('caretaker_vacancy_reports').where({ id }).update({
      status: 'confirmed', decided_by: auth.user.id, decided_at: trx.fn.now(), decision_note: input.note, reward_eligible: rewarded,
      ...(rewarded ? { landlord_notified_at: trx.fn.now() } : {}),
    });
    let rewardKes = 0;
    if (rewarded) {
      rewardKes = (await recordEarning(trx, { userId: r.reporter_id, kind: 'caretaker_vacancy_report', sourceType: 'vacancy_report', sourceId: id, buildingId: r.building_id })).amountKes;
      await notifyEach(trx, [names.lister_id], EVENT_REWARD_LANDLORD, { kind: 'reward_recorded', ...ctx, amountKes: rewardKes });
    }
    await notifyEach(trx, [r.reporter_id], EVENT_VACANCY_REPORT_DECISION, { kind: 'report_confirmed', ...ctx, rewarded, amountKes: rewardKes || null });
    return { id, status: 'confirmed' as const, rewarded };
  });
}

/** The landlord agreed (in person or in writing) that a caretaker may be rewarded for confirmed vacancy reports of this building. */
export async function recordConsent(auth: AuthContext, buildingId: string, input: { agreedAt: string; evidenceFileId: string | null }) {
  return withTx(async (trx) => {
    if (!(await trx('buildings').where({ id: buildingId }).first('id'))) throw notFound('Building not found.', { code: 'BUILDING_NOT_FOUND' });
    if (input.evidenceFileId && !(await trx('files').where({ id: input.evidenceFileId, uploaded_by: auth.user.id, visibility: 'restricted' }).whereNull('purged_at').first('id'))) {
      throw conflict('Upload the proof first with POST /files/evidence and send its id.', { code: 'FILE_NOT_FOUND' });
    }
    if (await trx('building_reward_consents').where({ building_id: buildingId }).whereNull('revoked_at').forUpdate().first('id')) {
      throw conflict('Consent is already recorded for this building.', { code: 'CONSENT_ALREADY_RECORDED' });
    }
    const [row] = (await trx('building_reward_consents').insert({ building_id: buildingId, agreed_at: input.agreedAt, recorded_by: auth.user.id, evidence_file_id: input.evidenceFileId }).returning('id')) as Array<{ id: string }>;
    await writeAudit(trx, { actorUserId: auth.user.id, actorType: 'user', action: 'reward_consent.record', objectType: 'building', objectId: buildingId, buildingId, changes: { agreedAt: input.agreedAt, evidenceFileId: input.evidenceFileId } });
    return { id: row!.id, buildingId, agreedAt: input.agreedAt };
  });
}

export async function revokeConsent(auth: AuthContext, buildingId: string) {
  return withTx(async (trx) => {
    const rows = await trx('building_reward_consents').where({ building_id: buildingId }).whereNull('revoked_at').update({ revoked_at: trx.fn.now(), revoked_by: auth.user.id }).returning('id');
    if (rows.length === 0) throw notFound('There is no active consent for this building.', { code: 'CONSENT_NOT_FOUND' });
    await writeAudit(trx, { actorUserId: auth.user.id, actorType: 'staff', action: 'reward_consent.revoke', objectType: 'building', objectId: buildingId, buildingId, changes: {} });
    return { buildingId, revoked: true };
  });
}
