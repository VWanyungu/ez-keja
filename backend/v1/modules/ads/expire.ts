import type { Knex } from 'knex';
import db from '../../db/knex.js';
import { writeAudit } from '../../lib/audit.js';
import { NAIROBI_TODAY_SQL } from '../../lib/engagement-settings.js';
import { EVENT_ADS_ENDING, notifyAdminsOnce } from '../../lib/notify.js';

export const WARN_DAYS = 7;

const SUBJECTS = [
  { table: 'ad_campaigns', object: 'ad_campaign', subject: 'campaign', name: 'advertiser_name' },
  { table: 'featured_placements', object: 'featured_placement', subject: 'placement', name: null },
  { table: 'service_providers', object: 'service_provider', subject: 'provider', name: 'name' },
] as const;

export interface ExpireResult {
  ended: number;
  warned: number;
}

/**
 * Daily. Eligibility is decided by dates at read time, so this only tidies status and warns:
 *  - active or paused rows whose end date (Nairobi) has passed become `ended` (reason "expired", one audit row each);
 *  - rows ending in exactly 7 days send N-52 to the Admins, once per row and end date (`notifyAdminsOnce`).
 * Safe to run twice: an ended row no longer matches, and the warning key is stored in the notification.
 */
export async function expireAds(conn: Knex = db): Promise<ExpireResult> {
  const result: ExpireResult = { ended: 0, warned: 0 };
  await conn.transaction(async (trx) => {
    for (const s of SUBJECTS) {
      const ended = (await trx(s.table)
        .whereIn('status', ['active', 'paused'])
        .whereRaw(`ends_on < ${NAIROBI_TODAY_SQL}`)
        .update({ status: 'ended', ...(s.table === 'service_providers' ? {} : { status_reason: 'expired' }) })
        .returning('id')) as Array<{ id: string }>;
      for (const { id } of ended) {
        await writeAudit(trx, { actorUserId: null, actorType: 'system', action: `ad.${s.subject}.end`, objectType: s.object, objectId: id, changes: { reason: 'expired' } });
      }
      result.ended += ended.length;

      const nameSql =
        s.name !== null
          ? `x.${s.name}`
          : "COALESCE((SELECT name FROM buildings WHERE id = x.building_id), (SELECT name FROM service_providers WHERE id = x.provider_id))";
      const { rows } = (await trx.raw(
        `SELECT x.id, ${nameSql} AS name, x.ends_on::text AS ends_on FROM ${s.table} x
          WHERE x.status IN ('active', 'paused') AND x.ends_on = ${NAIROBI_TODAY_SQL} + ${WARN_DAYS}`,
      )) as { rows: Array<{ id: string; name: string; ends_on: string }> };
      for (const r of rows) {
        result.warned += await notifyAdminsOnce(trx, EVENT_ADS_ENDING, `${s.subject}:${r.id}:${r.ends_on}`, { subject: s.subject, name: r.name, endsOn: r.ends_on });
      }
    }
  });
  return result;
}
