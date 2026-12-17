import type { Knex } from 'knex';
import db from '../db/knex.js';
import { conflict, notFound } from './http-error.js';
import { EVENT_EARNING, notifyEach } from './notify.js';

/**
 * The earnings ledger (design 02 D5, D6): signed append-only entries, a reversal is a negative row that points at
 * the original, payouts are recorded separately (modules/earnings). Everything here runs in the caller's
 * transaction, so an entry commits with the thing that earned it. Record only: no money moves.
 */
type Conn = Knex | Knex.Transaction;

export type EarningKind = 'weekly_verification' | 'building_approved' | 'assisted_search' | 'caretaker_vacancy_report' | 'adjustment';
type RatedKind = Exclude<EarningKind, 'adjustment'>;

const RATE_KEYS: Record<RatedKind, string> = {
  weekly_verification: 'earn_visit_kes',
  building_approved: 'earn_building_kes',
  assisted_search: 'earn_assisted_kes',
  caretaker_vacancy_report: 'earn_tip_kes',
};

/** A visit pays every week per building, so it is shown in the visit response instead of e-mailed each time. */
const SILENT_KINDS: readonly EarningKind[] = ['weekly_verification'];

/** The current rate, read from `settings` when the entry is created and then stored on the row. */
export async function earningRate(conn: Conn, kind: RatedKind): Promise<number> {
  const row = (await conn('settings').where({ key: RATE_KEYS[kind] }).first('value')) as { value: number } | undefined;
  if (!row) throw new Error(`Setting ${RATE_KEYS[kind]} is missing: run the seeds.`);
  return row.value;
}

export interface RecordEarningInput {
  userId: string;
  kind: RatedKind;
  /** Defaults to the current rate of the kind. */
  amountKes?: number;
  sourceType: string;
  sourceId: string;
  buildingId?: string | null;
}

export interface RecordedEarning {
  /** False when this source was already paid (a retry or the accrual job running twice): nothing was written. */
  inserted: boolean;
  entryId: string | null;
  amountKes: number;
}

/** `ON CONFLICT DO NOTHING` on (kind, source), so a retry can never pay twice. */
export async function recordEarning(trx: Knex.Transaction, input: RecordEarningInput): Promise<RecordedEarning> {
  const amountKes = input.amountKes ?? (await earningRate(trx, input.kind));
  const { rows } = (await trx.raw(
    `INSERT INTO earning_entries (user_id, kind, amount_kes, source_type, source_id, building_id)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (kind, source_id) WHERE reversal_of IS NULL AND kind <> 'adjustment' DO NOTHING
     RETURNING id`,
    [input.userId, input.kind, amountKes, input.sourceType, input.sourceId, input.buildingId ?? null],
  )) as { rows: Array<{ id: string }> };
  const entryId = rows[0]?.id ?? null;
  if (entryId && !SILENT_KINDS.includes(input.kind)) {
    await notifyEach(trx, [input.userId], EVENT_EARNING, { kind: 'earning', entryId, earningKind: input.kind, amountKes });
  }
  return { inserted: entryId !== null, entryId, amountKes };
}

export interface ReverseOptions {
  /** Null = the system. */
  actorUserId: string | null;
  note: string;
}

interface EntryRow {
  id: string;
  user_id: string;
  kind: EarningKind;
  amount_kes: number;
  source_type: string | null;
  source_id: string | null;
  building_id: string | null;
  reversal_of: string | null;
}

/** Inserts `-amount` pointing at the original. 409 `NOT_REVERSIBLE` for adjustments and reversals, `ALREADY_REVERSED` for a second try. */
export async function reverseEntry(trx: Knex.Transaction, entryId: string, opts: ReverseOptions): Promise<{ id: string; userId: string; amountKes: number }> {
  const entry = (await trx('earning_entries').where({ id: entryId }).first()) as EntryRow | undefined;
  if (!entry) throw notFound('Earning entry not found.', { code: 'ENTRY_NOT_FOUND' });
  if (entry.reversal_of || entry.kind === 'adjustment' || entry.amount_kes < 0) {
    throw conflict('Only an earned entry can be reversed. Correct an adjustment with another adjustment.', { code: 'NOT_REVERSIBLE' });
  }
  const { rows } = (await trx.raw(
    `INSERT INTO earning_entries (user_id, kind, amount_kes, source_type, source_id, building_id, reversal_of, note, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (reversal_of) WHERE reversal_of IS NOT NULL DO NOTHING
     RETURNING id`,
    [entry.user_id, entry.kind, -entry.amount_kes, entry.source_type, entry.source_id, entry.building_id, entry.id, opts.note, opts.actorUserId],
  )) as { rows: Array<{ id: string }> };
  if (!rows[0]) throw conflict('This entry was already reversed.', { code: 'ALREADY_REVERSED' });
  await notifyEach(trx, [entry.user_id], EVENT_EARNING, { kind: 'reversal', earningKind: entry.kind, amountKes: entry.amount_kes, reason: opts.note });
  return { id: rows[0].id, userId: entry.user_id, amountKes: -entry.amount_kes };
}

/** Reverses the entry a source paid, if there is one and it is still standing. Null otherwise (idempotent). */
export async function reverseBySource(trx: Knex.Transaction, kind: RatedKind, sourceId: string, opts: ReverseOptions) {
  const entry = (await trx('earning_entries')
    .where({ kind, source_id: sourceId })
    .whereNull('reversal_of')
    .whereNotExists(trx('earning_entries as r').whereRaw('r.reversal_of = earning_entries.id').select(trx.raw('1')))
    .first('id')) as { id: string } | undefined;
  return entry ? reverseEntry(trx, entry.id, opts) : null;
}

export interface Balance {
  earnedKes: number;
  reversedKes: number;
  paidKes: number;
  balanceKes: number;
}

export async function balanceOf(conn: Conn = db, userId: string): Promise<Balance> {
  const row = (await conn('earning_balances_v').where({ user_id: userId }).first()) as
    | { earned_kes: number; reversed_kes: number; paid_kes: number; balance_kes: number }
    | undefined;
  return {
    earnedKes: row?.earned_kes ?? 0,
    reversedKes: row?.reversed_kes ?? 0,
    paidKes: row?.paid_kes ?? 0,
    balanceKes: row?.balance_kes ?? 0,
  };
}
