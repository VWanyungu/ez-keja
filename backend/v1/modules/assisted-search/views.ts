import { getPaymentsPort, type ChargeStatus } from '../payments/port.js';
import type { Conn } from './shared.js';

type Row = Record<string, unknown>;

export type Audience = 'hunter' | 'staff';

const iso = (v: unknown): string | null => (v instanceof Date ? v.toISOString() : typeof v === 'string' ? v : null);

/** Candidates: the hunter sees shared ones only, and never the landlord's details or the permission file (design 02 section 2). */
export async function candidatesOf(conn: Conn, searchId: string, audience: Audience) {
  const { rows } = (await conn.raw(
    `SELECT c.id, c.kind, c.space_type_id, c.title, c.address_text, c.rent_kes, c.description, c.landlord_name, c.landlord_phone,
            c.agent_checked_at, c.agent_checked_note, c.shared_at, c.landlord_permission, c.permission_file_id, c.promoted_building_id,
            st.name AS space_type_name, b.id AS building_id, b.name AS building_name,
            COALESCE(b.verification_status, pb.verification_status) = 'verified' AS azkeja_verified
       FROM assisted_search_candidates c
       LEFT JOIN space_types st ON st.id = c.space_type_id
       LEFT JOIN buildings b ON b.id = st.building_id
       LEFT JOIN buildings pb ON pb.id = c.promoted_building_id
      WHERE c.search_id = ? ${audience === 'hunter' ? 'AND c.shared_at IS NOT NULL' : ''}
      ORDER BY c.created_at, c.id`,
    [searchId],
  )) as { rows: Row[] };
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    title: r.kind === 'listed' ? `${r.building_name} - ${r.space_type_name}` : r.title,
    addressText: r.address_text ?? null,
    rentKes: r.rent_kes ?? null,
    description: r.description ?? null,
    spaceTypeId: r.space_type_id ?? null,
    buildingId: r.building_id ?? r.promoted_building_id ?? null,
    azkejaVerified: r.azkeja_verified === true,
    sharedAt: iso(r.shared_at),
    ...(audience === 'staff'
      ? {
          landlordName: r.landlord_name ?? null,
          landlordPhone: r.landlord_phone ?? null,
          agentCheckedAt: iso(r.agent_checked_at),
          agentCheckedNote: r.agent_checked_note ?? null,
          landlordPermission: r.landlord_permission,
          permissionFileId: r.permission_file_id ?? null,
          promotedBuildingId: r.promoted_building_id ?? null,
        }
      : {}),
  }));
}

export async function viewingsOf(conn: Conn, searchId: string) {
  const { rows } = (await conn.raw(
    `SELECT id, candidate_id, scheduled_for, status FROM assisted_search_viewings WHERE search_id = ? ORDER BY scheduled_for, id`,
    [searchId],
  )) as { rows: Row[] };
  return rows.map((r) => ({ id: r.id, candidateId: r.candidate_id, scheduledFor: iso(r.scheduled_for), status: r.status }));
}

export async function timeEntriesOf(conn: Conn, searchId: string) {
  const { rows } = (await conn.raw(
    `SELECT id, agent_id, worked_on::text AS worked_on, minutes, note FROM assisted_search_time_entries WHERE search_id = ? ORDER BY worked_on, id`,
    [searchId],
  )) as { rows: Row[] };
  return rows.map((r) => ({ id: r.id, agentId: r.agent_id, workedOn: r.worked_on, minutes: r.minutes, note: r.note ?? null }));
}

export async function agreementDto(conn: Conn, searchId: string) {
  const { rows } = (await conn.raw(
    `SELECT id, terms_id, lang, area_id, area_name, budget_kes, space_category_id, move_in_date::text AS move_in_date, notes,
            price_kes, refund_kes, retained_kes, max_viewings, window_days, accepted_at
       FROM assisted_search_agreements WHERE search_id = ?`,
    [searchId],
  )) as { rows: Row[] };
  const a = rows[0];
  if (!a) return null;
  return {
    id: a.id, termsId: a.terms_id, lang: a.lang, areaId: a.area_id, areaName: a.area_name, budgetKes: a.budget_kes,
    spaceCategoryId: a.space_category_id, moveInDate: a.move_in_date, notes: a.notes ?? null,
    priceKes: a.price_kes, refundKes: a.refund_kes, retainedKes: a.retained_kes, maxViewings: a.max_viewings,
    windowDays: a.window_days, acceptedAt: iso(a.accepted_at),
  };
}

/** `chargeStatus` for the screen that polls while the hunter confirms on their phone. Null once nothing is pending to report. */
export async function chargeStatusOf(conn: Conn, searchId: string, status: string): Promise<ChargeStatus | null> {
  const rows = (await conn('assisted_search_charges').where({ search_id: searchId }).orderBy('created_at', 'desc').orderBy('id', 'desc').select('charge_id', 'applied_at')) as Array<{
    charge_id: string;
    applied_at: Date | null;
  }>;
  const last = rows[0];
  if (!last) return null;
  if (rows.some((r) => r.applied_at)) return 'succeeded';
  if (status !== 'awaiting_payment') return null;
  try {
    return (await getPaymentsPort().getCharge(last.charge_id))?.status ?? null;
  } catch {
    return null; // payments unavailable: the screen shows "checking"
  }
}

const SEARCH_SQL = `
  SELECT s.id, s.client_id, s.status, s.area_id, a.name AS area_name, s.budget_kes, s.space_category_id, c.name_en AS space_category_name,
         s.move_in_date::text AS move_in_date, s.notes, s.agent_id, ap.display_name AS agent_name, cp.display_name AS client_name,
         s.paid_at, s.assigned_at, s.due_at, s.started_at, s.outcome, s.outcome_summary, s.outcome_at, s.closed_at,
         s.refund_kes, s.refund_id, s.refunded_at, s.disputed_at, s.dispute_reason, s.cancel_reason, s.created_at
    FROM assisted_searches s
    JOIN areas a ON a.id = s.area_id
    JOIN space_categories c ON c.id = s.space_category_id
    LEFT JOIN profiles ap ON ap.user_id = s.agent_id
    LEFT JOIN profiles cp ON cp.user_id = s.client_id`;

export async function searchRows(conn: Conn, where: string, bindings: unknown[], tail = '') {
  const { rows } = (await conn.raw(`${SEARCH_SQL} WHERE ${where} ${tail}`, bindings as never[])) as { rows: Row[] };
  return rows;
}

/** The part every audience shares. `staff` adds ids and the hunter's name; the hunter sees the agent's name only. */
export function searchCore(r: Row, audience: Audience) {
  return {
    id: r.id,
    status: r.status,
    requirements: {
      areaId: r.area_id, areaName: r.area_name, budgetKes: r.budget_kes, spaceCategoryId: r.space_category_id,
      spaceCategoryName: r.space_category_name, moveInDate: r.move_in_date, notes: r.notes ?? null,
    },
    agent: r.agent_id ? { displayName: r.agent_name ?? null, ...(audience === 'staff' ? { id: r.agent_id } : {}) } : null,
    ...(audience === 'staff' ? { client: { id: r.client_id, displayName: r.client_name ?? null } } : {}),
    paidAt: iso(r.paid_at),
    assignedAt: iso(r.assigned_at),
    dueAt: iso(r.due_at),
    startedAt: iso(r.started_at),
    outcome: r.outcome ?? null,
    outcomeSummary: r.outcome_summary ?? null,
    outcomeAt: iso(r.outcome_at),
    closedAt: iso(r.closed_at),
    refund: r.refund_id ? { amountKes: r.refund_kes, refundedAt: iso(r.refunded_at), ...(audience === 'staff' ? { refundId: r.refund_id } : {}) } : null,
    disputedAt: iso(r.disputed_at),
    ...(audience === 'staff' ? { disputeReason: r.dispute_reason ?? null } : {}),
    cancelReason: r.cancel_reason ?? null,
    createdAt: iso(r.created_at),
  };
}
