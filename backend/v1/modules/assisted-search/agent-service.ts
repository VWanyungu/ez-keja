import db from '../../db/knex.js';
import { withTx } from '../../db/tx.js';
import { conflict, forbidden, notFound } from '../../lib/http-error.js';
import { recordEarning } from '../../lib/earnings.js';
import { keysetPage, keysetWhere } from '../../lib/keyset.js';
import { EVENT_ASSISTED_ADMIN, EVENT_ASSISTED_CANDIDATE, EVENT_ASSISTED_OUTCOME, EVENT_VIEWING, maintainerRecipients } from '../../lib/notify.js';
import type { AuthContext } from '../../middlewares/auth.js';
import { agentLoad } from './capacity.js';
import type { CandidateInput, ListSearchesQuery } from './schemas.js';
import {
  agreementOf, clearLandlordContacts, lockSearch, notFoundSearch, notifyAdmins, notifyUsers, stateChanged, transition, type Conn, type SearchRow,
} from './shared.js';
import { CONTACT_VISIBLE_STATUSES, type SearchStatus } from './state.js';
import { agreementDto, candidatesOf, searchCore, searchRows, timeEntriesOf, viewingsOf } from './views.js';

/** Agent side (role agent, agent_type agent). A search that is not assigned to the caller answers 404. */

const WORKING: readonly SearchStatus[] = ['searching', 'viewings_arranged'];

async function lockMine(trx: import('knex').Knex.Transaction, auth: AuthContext, id: string): Promise<SearchRow> {
  const search = await lockSearch(trx, id);
  if (search.agent_id !== auth.user.id) throw notFoundSearch();
  return search;
}

export async function listAgentSearches(auth: AuthContext, { limit, cursor, status }: ListSearchesQuery) {
  const where = keysetWhere('s.created_at', 's.id', cursor);
  const rows = await searchRows(
    db,
    `s.agent_id = ? ${status ? 'AND s.status = ?' : ''} ${where ? `AND ${where[0]}` : ''}`,
    [auth.user.id, ...(status ? [status] : []), ...(where ? where[1] : []), limit + 1],
    'ORDER BY s.created_at DESC, s.id DESC LIMIT ?',
  );
  const page = keysetPage(rows.map((r) => ({ ...r, id: r.id as string, cursor_t: (r.created_at as Date).toISOString() })), limit);
  return { items: page.items.map((r) => searchCore(r, 'staff')), nextCursor: page.nextCursor };
}

/** The agreement, the candidates with landlord details, and the hunter's e-mail and phone while the search is open (design 10 question 5). */
export async function getAgentSearch(auth: AuthContext, id: string) {
  const [r] = await searchRows(db, 's.id = ? AND s.agent_id = ?', [id, auth.user.id]);
  if (!r) throw notFoundSearch();
  let hunter: { displayName: string | null; email: string | null; phone: string | null } = { displayName: (r.client_name as string | null) ?? null, email: null, phone: null };
  if (CONTACT_VISIBLE_STATUSES.includes(r.status as SearchStatus)) {
    const c = (await db('auth_users as u').join('profiles as p', 'p.user_id', 'u.id').where('u.id', r.client_id as string).first('u.email', 'p.phone')) as { email: string; phone: string | null };
    hunter = { ...hunter, email: c.email, phone: c.phone };
  }
  return {
    ...searchCore(r, 'staff'),
    hunter,
    agreement: await agreementDto(db, id),
    candidates: await candidatesOf(db, id, 'staff'),
    viewings: await viewingsOf(db, id),
    timeEntries: await timeEntriesOf(db, id),
  };
}

export async function agentCapacity(auth: AuthContext) {
  const load = await agentLoad(db, auth.user.id);
  const open = (load ?? { open: 0 }).open;
  return { enabled: Boolean(load?.isActive), maxOpen: load?.maxOpen ?? 0, open, weeklyMinutesCap: load?.weeklyMinutesCap ?? 0, minutesThisWeek: load?.minutesThisWeek ?? 0 };
}

export async function startSearch(auth: AuthContext, id: string) {
  await withTx(async (trx) => {
    await lockMine(trx, auth, id);
    await transition(trx, id, ['assigned'], 'searching', { started_at: trx.fn.now() });
  });
  return getAgentSearch(auth, id);
}

export async function addCandidate(auth: AuthContext, id: string, input: CandidateInput) {
  const candidateId = await withTx(async (trx) => {
    const search = await lockMine(trx, auth, id);
    if (!WORKING.includes(search.status)) throw stateChanged();
    if (input.kind === 'listed') {
      const st = await trx('space_types as st').join('buildings as b', 'b.id', 'st.building_id')
        .where({ 'st.id': input.spaceTypeId, 'b.status': 'published' }).whereNull('st.removed_at').first('st.id');
      if (!st) throw notFound('Space type not found.', { code: 'SPACE_TYPE_NOT_FOUND' });
      if (await trx('assisted_search_candidates').where({ search_id: id, space_type_id: input.spaceTypeId }).first('id')) {
        throw conflict('This unit is already a candidate.', { code: 'CANDIDATE_EXISTS' });
      }
      return ((await trx('assisted_search_candidates').insert({ search_id: id, kind: 'listed', space_type_id: input.spaceTypeId }).returning('id')) as Array<{ id: string }>)[0]!.id;
    }
    return ((await trx('assisted_search_candidates').insert({
      search_id: id, kind: 'unlisted', title: input.title, address_text: input.addressText, rent_kes: input.rentKes,
      description: input.description, landlord_name: input.landlordName, landlord_phone: input.landlordPhone,
    }).returning('id')) as Array<{ id: string }>)[0]!.id;
  });
  return { id: candidateId };
}

interface CandidateRow {
  id: string;
  kind: 'listed' | 'unlisted';
  space_type_id: string | null;
  title: string | null;
  agent_checked_at: Date | null;
  shared_at: Date | null;
  landlord_permission: string;
  permission_file_id: string | null;
  promoted_building_id: string | null;
}

async function candidateOf(trx: import('knex').Knex.Transaction, searchId: string, candidateId: string): Promise<CandidateRow> {
  const c = (await trx('assisted_search_candidates').where({ id: candidateId, search_id: searchId }).forUpdate().first()) as CandidateRow | undefined;
  if (!c) throw notFound('Candidate not found.', { code: 'CANDIDATE_NOT_FOUND' });
  return c;
}

export async function markChecked(auth: AuthContext, id: string, candidateId: string, note: string | null) {
  await withTx(async (trx) => {
    const search = await lockMine(trx, auth, id);
    if (!WORKING.includes(search.status)) throw stateChanged();
    await candidateOf(trx, id, candidateId);
    await trx('assisted_search_candidates').where({ id: candidateId }).update({ agent_checked_at: trx.fn.now(), agent_checked_note: note });
  });
  return { id: candidateId };
}

export async function shareCandidate(auth: AuthContext, id: string, candidateId: string) {
  await withTx(async (trx) => {
    const search = await lockMine(trx, auth, id);
    if (!WORKING.includes(search.status)) throw stateChanged();
    const c = await candidateOf(trx, id, candidateId);
    if (c.kind === 'unlisted' && !c.agent_checked_at) {
      throw conflict('Mark that you have seen this unit before you share it.', { code: 'CANDIDATE_NOT_CHECKED' });
    }
    if (c.shared_at) return;
    await trx('assisted_search_candidates').where({ id: candidateId }).update({ shared_at: trx.fn.now() });
    const [view] = await candidatesOf(trx, id, 'hunter').then((all) => all.filter((x) => x.id === candidateId));
    await notifyUsers(trx, [search.client_id], EVENT_ASSISTED_CANDIDATE, 'candidate_shared', {
      searchId: id, candidateId, title: view?.title ?? null, azkejaVerified: view?.azkejaVerified === true,
    });
  });
  return { id: candidateId };
}

async function restrictedOwnFile(conn: Conn, fileId: string, userId: string): Promise<void> {
  const f = await conn('files').where({ id: fileId, uploaded_by: userId, visibility: 'restricted' }).whereNull('purged_at').first('id');
  if (!f) throw conflict('Upload the proof first with POST /files/evidence and send its id.', { code: 'FILE_NOT_FOUND' });
}

export async function setLandlordPermission(auth: AuthContext, id: string, candidateId: string, input: { status: 'not_asked' | 'granted' | 'refused'; fileId: string | null }) {
  await withTx(async (trx) => {
    const search = await lockMine(trx, auth, id);
    if (!WORKING.includes(search.status)) throw stateChanged();
    const c = await candidateOf(trx, id, candidateId);
    if (c.promoted_building_id) throw conflict('This unit is already listed.', { code: 'ALREADY_PROMOTED' });
    if (input.fileId) await restrictedOwnFile(trx, input.fileId, auth.user.id);
    await trx('assisted_search_candidates').where({ id: candidateId }).update({ landlord_permission: input.status, permission_file_id: input.fileId });
  });
  return { id: candidateId, landlordPermission: input.status };
}

/** Links an unlisted unit to the building the agent listed for it, once the landlord gave permission (BR on unlisted units). */
export async function promoteCandidate(auth: AuthContext, id: string, candidateId: string, buildingId: string) {
  await withTx(async (trx) => {
    const search = await lockMine(trx, auth, id);
    if (!WORKING.includes(search.status)) throw stateChanged();
    const c = await candidateOf(trx, id, candidateId);
    if (c.kind !== 'unlisted') throw conflict('Only an unlisted unit can be promoted.', { code: 'NOT_UNLISTED' });
    if (c.landlord_permission !== 'granted' || !c.permission_file_id) {
      throw conflict('The landlord has not given recorded permission to list this unit.', { code: 'LANDLORD_PERMISSION_MISSING' });
    }
    if (!(await trx('buildings').where({ id: buildingId }).first('id'))) throw notFound('Building not found.', { code: 'BUILDING_NOT_FOUND' });
    if (!(await trx('building_maintainers').where({ building_id: buildingId, user_id: auth.user.id }).first('id'))) {
      throw forbidden('You do not maintain this building.', { code: 'NOT_A_MAINTAINER' });
    }
    await trx('assisted_search_candidates').where({ id: candidateId }).update({ promoted_building_id: buildingId });
  });
  return { id: candidateId, promotedBuildingId: buildingId };
}

export async function scheduleViewing(auth: AuthContext, id: string, input: { candidateId: string; scheduledFor: string }) {
  return withTx(async (trx) => {
    const search = await lockMine(trx, auth, id); // the row lock is what makes the viewing limit hold under concurrent bookings
    if (!WORKING.includes(search.status)) throw stateChanged();
    const agreement = (await agreementOf(trx, id))!;
    if (Date.now() > search.due_at!.getTime() || Date.parse(input.scheduledFor) > search.due_at!.getTime()) {
      throw conflict('The search window has ended, so no more viewings can be arranged.', { code: 'VIEWING_WINDOW_PASSED', data: { dueAt: search.due_at } });
    }
    const c = await candidateOf(trx, id, input.candidateId);
    if (c.kind === 'unlisted' && !c.agent_checked_at) throw conflict('Mark that you have seen this unit first.', { code: 'CANDIDATE_NOT_CHECKED' });
    const used = (await trx('assisted_search_viewings').where({ search_id: id }).whereNot({ status: 'cancelled_by_agent' }).count({ n: 'id' }).first()) as { n: string };
    if (Number(used.n) >= agreement.max_viewings) {
      throw conflict(`This search includes ${agreement.max_viewings} viewings and they are used up.`, { code: 'VIEWING_LIMIT_REACHED' });
    }
    const [row] = (await trx('assisted_search_viewings').insert({ search_id: id, candidate_id: c.id, scheduled_for: input.scheduledFor, arranged_by: auth.user.id }).returning('id')) as Array<{ id: string }>;
    if (search.status === 'searching') await transition(trx, id, ['searching'], 'viewings_arranged');
    await notifyUsers(trx, [search.client_id], EVENT_ASSISTED_CANDIDATE, 'viewing_scheduled', { searchId: id, viewingId: row!.id, candidateId: c.id, scheduledFor: input.scheduledFor });
    // A listed building's maintainers are told, as for any viewing (N-07, kind assisted_viewing).
    if (c.space_type_id) {
      const st = (await trx('space_types as st').join('buildings as b', 'b.id', 'st.building_id').where('st.id', c.space_type_id).first('st.name as space_type_name', 'b.id as building_id', 'b.name as building_name')) as { space_type_name: string; building_id: string; building_name: string };
      await notifyUsers(trx, await maintainerRecipients(trx, st.building_id), EVENT_VIEWING, 'assisted_viewing', {
        searchId: id, spaceTypeId: c.space_type_id, spaceTypeName: st.space_type_name, buildingId: st.building_id, buildingName: st.building_name, proposedFor: input.scheduledFor,
      });
    }
    return { id: row!.id };
  });
}

export async function patchViewing(auth: AuthContext, id: string, viewingId: string, patch: { status?: 'done' | 'no_show' | 'cancelled_by_agent'; scheduledFor?: string }) {
  await withTx(async (trx) => {
    const search = await lockMine(trx, auth, id);
    if (!WORKING.includes(search.status)) throw stateChanged();
    const v = (await trx('assisted_search_viewings').where({ id: viewingId, search_id: id }).forUpdate().first('id', 'status', 'candidate_id')) as { id: string; status: string; candidate_id: string } | undefined;
    if (!v) throw notFound('Viewing not found.', { code: 'VIEWING_NOT_FOUND' });
    if (v.status !== 'scheduled') throw conflict('This viewing is already closed.', { code: 'VIEWING_NOT_CANCELLABLE' });
    if (patch.scheduledFor && (Date.now() > search.due_at!.getTime() || Date.parse(patch.scheduledFor) > search.due_at!.getTime())) {
      throw conflict('The search window ends before that time.', { code: 'VIEWING_WINDOW_PASSED', data: { dueAt: search.due_at } });
    }
    await trx('assisted_search_viewings').where({ id: viewingId }).update(patch.status ? { status: patch.status } : { scheduled_for: patch.scheduledFor });
    if (patch.status === 'cancelled_by_agent' || patch.scheduledFor) {
      await notifyUsers(trx, [search.client_id], EVENT_ASSISTED_CANDIDATE, 'viewing_changed', {
        searchId: id, viewingId, candidateId: v.candidate_id, ...(patch.scheduledFor ? { scheduledFor: patch.scheduledFor } : { cancelled: true }),
      });
    }
  });
  return { id: viewingId };
}

export async function logTime(auth: AuthContext, id: string, input: { minutes: number; workedOn: string; note: string | null }) {
  return withTx(async (trx) => {
    const search = await lockMine(trx, auth, id);
    if (!WORKING.includes(search.status)) throw stateChanged();
    const [row] = (await trx('assisted_search_time_entries').insert({ search_id: id, agent_id: auth.user.id, worked_on: input.workedOn, minutes: input.minutes, note: input.note }).returning('id')) as Array<{ id: string }>;
    return { id: row!.id };
  });
}

/** found -> completed (agent pay accrues now, D4); nothing found -> refund_pending for Admin. Pay never accrues on the claim itself. */
export async function recordOutcome(auth: AuthContext, id: string, input: { outcome: 'found' | 'nothing_found'; summary: string | null }) {
  await withTx(async (trx) => {
    const search = await lockMine(trx, auth, id);
    if (!WORKING.includes(search.status)) throw stateChanged();
    const base = { outcome: input.outcome, outcome_summary: input.summary, outcome_at: trx.fn.now() };
    if (input.outcome === 'found') {
      const shared = (await trx('assisted_search_candidates').where({ search_id: id }).whereNotNull('shared_at').count({ n: 'id' }).first()) as { n: string };
      if (Number(shared.n) < 1) throw conflict('Share at least one candidate with the hunter before you close the search.', { code: 'OUTCOME_NEEDS_CANDIDATE' });
      await transition(trx, id, [...WORKING], 'completed', { ...base, closed_at: trx.fn.now() });
      await recordEarning(trx, { userId: auth.user.id, kind: 'assisted_search', sourceType: 'assisted_search', sourceId: id });
      await clearLandlordContacts(trx, id);
      await notifyUsers(trx, [search.client_id], EVENT_ASSISTED_OUTCOME, 'completed', { searchId: id });
      return;
    }
    const time = (await trx('assisted_search_time_entries').where({ search_id: id }).count({ n: 'id' }).first()) as { n: string };
    if (Number(time.n) < 1) throw conflict('Log the time you spent before you report that nothing was found.', { code: 'OUTCOME_NEEDS_TIME_LOG' });
    await transition(trx, id, [...WORKING], 'refund_pending', base);
    await notifyAdmins(trx, EVENT_ASSISTED_ADMIN, 'refund_pending', { searchId: id });
  });
  return getAgentSearch(auth, id);
}
