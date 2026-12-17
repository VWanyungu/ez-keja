import { createHash } from 'node:crypto';
import type { Knex } from 'knex';
import db from '../../db/knex.js';
import { activePassUserIds } from '../../lib/entitlement.js';
import { createNotifications } from '../../lib/notify.js';
import { EVENT_VACANCY_ALERT } from '../../lib/notify.js';
import { hasActiveMaintainerSql } from '../../lib/public-catalogue.js';
import { manageUrl, unsubscribeUrl } from './token.js';

export const SIGNAL_MAX_AGE_HOURS = 6;
export const COOLDOWN_HOURS = 24;
export const MAX_EMAILS_PER_DAY = 3;
export const MAX_UNITS_PER_DIGEST = 10;
const BATCH = 200;
const KM_PER_DEGREE = 111.32;

export interface DispatchResult {
  signals: number;
  stale: number;
  /** Signals whose unit was no longer live, vacant and published when re-read. */
  notLive: number;
  digests: number;
  units: number;
}

interface Signal {
  id: string;
  space_type_id: string;
  created_at: Date;
}

interface Unit {
  id: string;
  name: string;
  category_id: string;
  currency_id: string;
  currency_code: string;
  rent_amount: string;
  building_id: string;
  building_name: string;
  area_id: string;
  area_name: string;
  latitude: string;
  longitude: string;
}

interface Match {
  alert_id: string;
  user_id: string;
}

/**
 * Every 5 minutes (jobs/dispatch-vacancy-alerts.ts). One transaction per run:
 *  1. claim unprocessed signals (`FOR UPDATE SKIP LOCKED`, so two runs or two instances never share one) and mark them
 *     processed, so nothing is ever replayed;
 *  2. ignore signals older than 6 h (a late job must not announce yesterday's vacancy);
 *  3. re-read the live state (space type live and vacant, building published, an active maintainer);
 *  4. match active alerts: area, or bounding box then haversine; category; fixed rent in the alert's currency;
 *     not the building's own maintainers; not in the 24 h cooldown of that alert and unit;
 *  5. keep subscribers whose account is active and who still hold a pass (`activePassUserIds`; a lapsed pass is skipped,
 *     the alert is kept, nothing is replayed after renewal);
 *  6. at most 3 alert e-mails per user per Nairobi day, one digest per user per run with up to 10 units;
 *  7. write one N-50 notification (+ log rows for the cooldown) per digest; `deliver-notifications` sends it, and
 *     re-checks the pass at delivery.
 */
export async function dispatchVacancyAlerts(options: { now?: Date; conn?: Knex; env?: NodeJS.ProcessEnv } = {}): Promise<DispatchResult> {
  const conn = options.conn ?? db;
  const now = (options.now ?? new Date()).toISOString();
  const result: DispatchResult = { signals: 0, stale: 0, notLive: 0, digests: 0, units: 0 };

  await conn.transaction(async (trx) => {
    const signals = (
      (await trx.raw(
        `SELECT id, space_type_id, created_at FROM vacancy_signals
          WHERE processed_at IS NULL ORDER BY created_at, id LIMIT ? FOR UPDATE SKIP LOCKED`,
        [BATCH],
      )) as { rows: Signal[] }
    ).rows;
    result.signals = signals.length;
    if (signals.length === 0) return;
    await trx('vacancy_signals').whereIn('id', signals.map((s) => s.id)).update({ processed_at: now });

    const cutoff = new Date(Date.parse(now) - SIGNAL_MAX_AGE_HOURS * 3_600_000);
    const fresh = signals.filter((s) => s.created_at >= cutoff);
    result.stale = signals.length - fresh.length;
    if (fresh.length === 0) return;

    const { rows: units } = (await trx.raw(
      `SELECT st.id, st.name, st.category_id, st.currency_id, cu.code AS currency_code, st.rent_amount::text AS rent_amount,
              b.id AS building_id, b.name AS building_name, b.area_id, ar.name AS area_name,
              b.latitude::text AS latitude, b.longitude::text AS longitude
         FROM space_types st
         JOIN buildings b ON b.id = st.building_id
         JOIN areas ar ON ar.id = b.area_id
         JOIN currencies cu ON cu.id = st.currency_id
        WHERE st.id = ANY(?::uuid[]) AND st.removed_at IS NULL AND st.vacant_count > 0
          AND b.status = 'published' AND ${hasActiveMaintainerSql('b')}`,
      [[...new Set(fresh.map((s) => s.space_type_id))]],
    )) as { rows: Unit[] };
    const live = new Map(units.map((u) => [u.id, u]));
    result.notLive = fresh.filter((s) => !live.has(s.space_type_id)).length;

    // user -> unit id -> the alerts of that user that matched it
    const byUser = new Map<string, Map<string, { unit: Unit; alertIds: Set<string> }>>();
    for (const unit of live.values()) {
      const lat = Number(unit.latitude);
      const lng = Number(unit.longitude);
      const { rows } = (await trx.raw(
        `SELECT a.id AS alert_id, a.user_id
           FROM vacancy_alerts a
           JOIN profiles p ON p.user_id = a.user_id AND p.account_status = 'active' AND p.erased_at IS NULL
          WHERE a.is_active AND a.deleted_at IS NULL
            AND (a.area_id = ?
                 OR (a.area_id IS NULL
                     AND a.center_lat BETWEEN ?::float8 - a.radius_km::float8 / ${KM_PER_DEGREE} AND ?::float8 + a.radius_km::float8 / ${KM_PER_DEGREE}
                     AND 6371 * 2 * asin(sqrt(power(sin(radians(?::float8 - a.center_lat::float8) / 2), 2)
                           + cos(radians(a.center_lat::float8)) * cos(radians(?::float8))
                           * power(sin(radians(?::float8 - a.center_lng::float8) / 2), 2))) <= a.radius_km::float8))
            AND (a.category_id IS NULL OR a.category_id = ?)
            AND (a.currency_id IS NULL
                 OR (a.currency_id = ? AND (a.rent_min IS NULL OR ?::numeric >= a.rent_min) AND (a.rent_max IS NULL OR ?::numeric <= a.rent_max)))
            AND NOT EXISTS (SELECT 1 FROM building_maintainers m WHERE m.building_id = ? AND m.user_id = a.user_id)
            AND NOT EXISTS (SELECT 1 FROM vacancy_alert_log l
                             WHERE l.alert_id = a.id AND l.space_type_id = ?
                               AND l.created_at > ?::timestamptz - make_interval(hours => ?))`,
        [
          unit.area_id, lat, lat, lat, lat, lng, unit.category_id, unit.currency_id, unit.rent_amount, unit.rent_amount,
          unit.building_id, unit.id, now, COOLDOWN_HOURS,
        ],
      )) as { rows: Match[] };
      for (const m of rows) {
        const perUnit = byUser.get(m.user_id) ?? new Map();
        const entry = perUnit.get(unit.id) ?? { unit, alertIds: new Set<string>() };
        entry.alertIds.add(m.alert_id);
        perUnit.set(unit.id, entry);
        byUser.set(m.user_id, perUnit);
      }
    }
    if (byUser.size === 0) return;

    const entitled = await activePassUserIds([...byUser.keys()], trx, options.env ?? process.env);
    const signalIds = fresh.map((s) => s.id).sort();
    for (const userId of [...byUser.keys()].filter((u) => entitled.has(u)).sort()) {
      const sentToday = (await trx('notifications')
        .where({ user_id: userId, event_code: EVENT_VACANCY_ALERT })
        .whereRaw("(created_at AT TIME ZONE 'Africa/Nairobi')::date = (?::timestamptz AT TIME ZONE 'Africa/Nairobi')::date", [now])
        .count({ n: 'id' })
        .first()) as { n: string | number };
      if (Number(sentToday.n) >= MAX_EMAILS_PER_DAY) continue;

      const entries = [...byUser.get(userId)!.values()].sort((a, b) => (a.unit.id < b.unit.id ? -1 : 1)).slice(0, MAX_UNITS_PER_DIGEST);
      const alertIds = [...new Set(entries.flatMap((e) => [...e.alertIds]))].sort();
      const dedupeKey = createHash('sha1').update(`${userId}|${signalIds.join(',')}`).digest('hex');
      if (await trx('notifications').where({ event_code: EVENT_VACANCY_ALERT }).whereRaw("payload->>'dedupeKey' = ?", [dedupeKey]).first('id')) continue;

      await createNotifications(trx, [
        {
          userId,
          eventCode: EVENT_VACANCY_ALERT,
          payload: {
            dedupeKey,
            alertIds,
            manageUrl: manageUrl(),
            unsubscribe: alertIds.map((alertId) => ({ alertId, url: unsubscribeUrl(alertId) })),
            units: entries.map(({ unit }) => ({
              spaceTypeId: unit.id,
              spaceTypeName: unit.name,
              buildingId: unit.building_id,
              buildingName: unit.building_name,
              areaName: unit.area_name,
              rentAmount: Number(unit.rent_amount),
              currencyCode: unit.currency_code,
            })),
          },
        },
      ]);
      const notification = (await trx('notifications')
        .where({ user_id: userId, event_code: EVENT_VACANCY_ALERT })
        .whereRaw("payload->>'dedupeKey' = ?", [dedupeKey])
        .first('id')) as { id: string };
      await trx('vacancy_alert_log').insert(
        entries.flatMap((e) => [...e.alertIds].map((alertId) => ({ alert_id: alertId, space_type_id: e.unit.id, notification_id: notification.id, created_at: now }))),
      );
      result.digests += 1;
      result.units += entries.length;
    }
  });
  return result;
}
