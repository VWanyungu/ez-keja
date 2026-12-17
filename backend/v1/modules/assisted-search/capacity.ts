import type { Knex } from 'knex';
import { conflict } from '../../lib/http-error.js';
import { nairobiWeekStart } from '../visits/week.js';
import { AGENT_OPEN_STATUSES, COMMITTED_STATUSES } from './state.js';

type Conn = Knex | Knex.Transaction;

export interface AgentLoad {
  userId: string;
  isActive: boolean;
  maxOpen: number;
  weeklyMinutesCap: number;
  open: number;
  minutesThisWeek: number;
}

/** Pure rule (unit-tested): room for one more search, under both caps. */
export const hasRoom = (load: Pick<AgentLoad, 'maxOpen' | 'weeklyMinutesCap' | 'open' | 'minutesThisWeek'>): boolean =>
  load.open < load.maxOpen && load.minutesThisWeek < load.weeklyMinutesCap;

/** Null when Admin never enabled this person for assisted search. `excludeSearchId`: a search being reassigned does not count against its own agent. */
export async function agentLoad(conn: Conn, userId: string, now = new Date(), excludeSearchId?: string): Promise<AgentLoad | null> {
  const row = (await conn('assisted_agents').where({ user_id: userId }).first('is_active', 'max_open', 'weekly_minutes_cap')) as
    | { is_active: boolean; max_open: number; weekly_minutes_cap: number }
    | undefined;
  if (!row) return null;
  const open = (await conn('assisted_searches')
    .where({ agent_id: userId })
    .whereIn('status', [...AGENT_OPEN_STATUSES])
    .modify((q) => {
      if (excludeSearchId) q.whereNot({ id: excludeSearchId });
    })
    .count({ n: 'id' })
    .first()) as { n: string };
  const minutes = (await conn('assisted_search_time_entries')
    .where({ agent_id: userId })
    .where('worked_on', '>=', nairobiWeekStart(now))
    .sum({ n: 'minutes' })
    .first()) as { n: string | null };
  return {
    userId,
    isActive: row.is_active,
    maxOpen: row.max_open,
    weeklyMinutesCap: row.weekly_minutes_cap,
    open: Number(open.n),
    minutesThisWeek: Number(minutes.n ?? 0),
  };
}

/** Intake rule (design section 3): paid-and-open searches against the active agents' total slots, checked before any charge. */
export async function intakeCapacity(conn: Conn): Promise<{ slots: number; committed: number; hasRoom: boolean }> {
  const slots = (await conn('assisted_agents').where({ is_active: true }).sum({ n: 'max_open' }).first()) as { n: string | null };
  const committed = (await conn('assisted_searches').whereIn('status', [...COMMITTED_STATUSES]).count({ n: 'id' }).first()) as { n: string };
  const total = Number(slots.n ?? 0);
  return { slots: total, committed: Number(committed.n), hasRoom: Number(committed.n) < total };
}

/**
 * Assign rule: the agent must be enabled, and have room unless Admin gives an override reason (which the caller audits).
 * The agent row is locked so two concurrent assigns to one agent cannot both squeeze in under the cap.
 */
export async function assertAgentCanTake(
  trx: Knex.Transaction,
  agentId: string,
  opts: { overrideReason: string | null; searchId: string; now?: Date },
): Promise<{ overridden: boolean }> {
  await trx('assisted_agents').where({ user_id: agentId }).forUpdate().first('id');
  const load = await agentLoad(trx, agentId, opts.now, opts.searchId);
  if (!load || !load.isActive) {
    throw conflict('This agent is not enabled for assisted search.', { code: 'AGENT_NOT_ENABLED' });
  }
  if (hasRoom(load)) return { overridden: false };
  if (!opts.overrideReason) {
    throw conflict('This agent is at capacity. Give an override reason to assign anyway.', {
      code: 'AGENT_AT_CAPACITY',
      data: { open: load.open, maxOpen: load.maxOpen, minutesThisWeek: load.minutesThisWeek, weeklyMinutesCap: load.weeklyMinutesCap },
    });
  }
  return { overridden: true };
}
