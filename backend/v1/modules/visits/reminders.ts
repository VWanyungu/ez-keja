import db from '../../db/knex.js';
import { withTx } from '../../db/tx.js';
import { createNotifications, EVENT_VISITS_DUE } from '../../lib/notify.js';
import { nairobiDate } from './week.js';

/**
 * Daily 08:15 job body: assigned buildings with no recorded visit for `visit_reminder_after_days` days (counted from the
 * last visit, or from the assignment if there was none), one combined N-41 per agent per Nairobi day. The dedupe key sits in the
 * payload (same pattern as notifyAdminsOnce); an advisory lock makes check-then-insert safe on two instances.
 */
export async function sendVisitReminders(now = new Date()): Promise<{ agents: number; buildings: number }> {
  const afterDays = ((await db('settings').where({ key: 'visit_reminder_after_days' }).first('value')) as { value: number }).value;
  const { rows } = (await db.raw(
    `SELECT a.agent_id, b.id AS building_id, b.name AS building_name
       FROM agent_building_assignments a
       JOIN buildings b ON b.id = a.building_id AND b.status = 'published'
       JOIN profiles p ON p.user_id = a.agent_id AND p.account_status = 'active' AND p.erased_at IS NULL
       LEFT JOIN LATERAL (SELECT max(v.visited_at) AS at FROM building_visits v WHERE v.building_id = a.building_id AND v.status = 'recorded') lv ON true
      WHERE a.ended_at IS NULL AND COALESCE(lv.at, a.created_at) < ?::timestamptz - make_interval(days => ?)
      ORDER BY a.agent_id, b.name`,
    [now.toISOString(), afterDays],
  )) as { rows: Array<{ agent_id: string; building_id: string; building_name: string }> };

  const byAgent = new Map<string, Array<{ id: string; name: string }>>();
  for (const r of rows) byAgent.set(r.agent_id, [...(byAgent.get(r.agent_id) ?? []), { id: r.building_id, name: r.building_name }]);

  let sent = 0;
  for (const [agentId, buildings] of byAgent) {
    const dedupeKey = `visits-due:${agentId}:${nairobiDate(now)}`;
    const wrote = await withTx(async (trx) => {
      await trx.raw('SELECT pg_advisory_xact_lock(hashtext(?))', [`notify-once:${EVENT_VISITS_DUE}`]);
      if (await trx('notifications').where({ user_id: agentId, event_code: EVENT_VISITS_DUE }).whereRaw("payload->>'dedupeKey' = ?", [dedupeKey]).first('id')) return 0;
      return createNotifications(trx, [{ userId: agentId, eventCode: EVENT_VISITS_DUE, payload: { kind: 'visits_due', count: buildings.length, buildings: buildings.slice(0, 10), dedupeKey } }]);
    });
    sent += wrote;
  }
  return { agents: sent, buildings: rows.length };
}
