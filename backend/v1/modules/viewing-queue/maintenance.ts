import type { Knex } from 'knex';
import db from '../../db/knex.js';
import { notifyBooking } from '../../lib/engagement-events.js';
import { readSettings } from '../../lib/engagement-settings.js';
import { QUEUE_SETTING_DEFAULTS } from './service.js';

export const REMINDER_LEAD_HOURS = 3;

export interface MaintenanceResult {
  reminders: number;
  noShows: number;
}

interface Booked {
  request_id: string;
  client_id: string;
  session_id: string;
  building_id: string;
  building_name: string;
  space_type_name: string;
  slot_start: Date;
}

const BOOKED_JOIN = `
  JOIN viewing_sessions s ON s.id = v.session_id
  JOIN space_types st ON st.id = v.space_type_id
  JOIN buildings b ON b.id = s.building_id`;
const BOOKED_COLUMNS =
  'v.id AS request_id, v.client_id, s.id AS session_id, b.id AS building_id, b.name AS building_name, st.name AS space_type_name, v.requested_for AS slot_start';

/**
 * Every 15 minutes (jobs/viewing-maintenance.ts). Idempotent: a reminder is claimed with
 * `UPDATE ... WHERE reminder_sent_at IS NULL RETURNING`, and a no-show is a compare-and-swap on `status = 'waiting'`.
 *  - N-53 `reminder` to a booked hunter {REMINDER_LEAD_HOURS} h before the slot.
 *  - A booking nobody marked as arrived by the slot's end plus the grace becomes `no_show` (N-53 `no_show`).
 */
export async function runViewingMaintenance(options: { now?: Date; conn?: Knex } = {}): Promise<MaintenanceResult> {
  const conn = options.conn ?? db;
  const now = (options.now ?? new Date()).toISOString();
  const cfg = await readSettings(conn, QUEUE_SETTING_DEFAULTS);

  const reminders = await conn.transaction(async (trx) => {
    const { rows } = (await trx.raw(
      `UPDATE viewing_requests r SET reminder_sent_at = ?::timestamptz
         FROM viewing_requests v ${BOOKED_JOIN}
        WHERE r.id = v.id AND v.session_id IS NOT NULL AND v.status = 'accepted' AND v.reminder_sent_at IS NULL
          AND s.status = 'open'
          AND v.requested_for > ?::timestamptz AND v.requested_for <= ?::timestamptz + make_interval(hours => ?)
        RETURNING ${BOOKED_COLUMNS}`,
      [now, now, now, REMINDER_LEAD_HOURS],
    )) as { rows: Booked[] };
    for (const b of rows) {
      await notifyBooking(trx, b.client_id, { kind: 'reminder', viewingId: b.request_id, sessionId: b.session_id, buildingId: b.building_id, buildingName: b.building_name, spaceTypeName: b.space_type_name, slotStart: b.slot_start.toISOString() });
    }
    return rows.length;
  });

  const noShows = await conn.transaction(async (trx) => {
    const { rows } = (await trx.raw(
      `UPDATE viewing_queue_entries e SET status = 'no_show', finished_at = ?::timestamptz
         FROM viewing_requests v ${BOOKED_JOIN}
        WHERE e.viewing_request_id = v.id AND e.kind = 'booking' AND e.status = 'waiting' AND e.arrived_at IS NULL
          AND v.status = 'accepted'
          AND v.requested_for + make_interval(mins => s.slot_minutes + ?) < ?::timestamptz
        RETURNING ${BOOKED_COLUMNS}`,
      [now, cfg.viewing_arrival_grace_min, now],
    )) as { rows: Booked[] };
    for (const b of rows) {
      await notifyBooking(trx, b.client_id, { kind: 'no_show', viewingId: b.request_id, sessionId: b.session_id, buildingId: b.building_id, buildingName: b.building_name, spaceTypeName: b.space_type_name, slotStart: b.slot_start.toISOString() });
    }
    return rows.length;
  });
  return { reminders, noShows };
}
