import type { Knex } from 'knex';
import { EVENT_VIEWING_BOOKING, notifyEach } from './notify.js';

/** Kinds of the N-53 notice (viewing booking and queue). The template in templates-engagement.ts renders each. */
export type BookingNoticeKind = 'booked' | 'reminder' | 'session_cancelled' | 'no_show';

export interface BookingNotice {
  kind: BookingNoticeKind;
  viewingId: string;
  sessionId: string;
  buildingId: string;
  buildingName: string;
  spaceTypeName: string | null;
  /** ISO time of the slot. */
  slotStart: string;
  reason?: string | null;
}

/** N-53 to one hunter. Ids and public names only (design 5.5). Call inside the caller's transaction. */
export const notifyBooking = (trx: Knex.Transaction, userId: string, notice: BookingNotice): Promise<number> =>
  notifyEach(trx, [userId], EVENT_VIEWING_BOOKING, { ...notice });
