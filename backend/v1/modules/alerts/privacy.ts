import type { PrivacyHook } from '../../lib/privacy-hooks.js';

/**
 * Erasure and export for the engagement data (release 2 design 03, owner: Agent P3). Policy, recorded in the design file:
 *  - vacancy alerts: switched off and soft-deleted, and every criterion is cleared (an alert is a stated wish to live
 *    somewhere, which is personal data); the unsubscribe token is stateless so nothing is stored to erase;
 *  - upcoming booked viewing slots: cancelled (reason `client`), so the slot is freed and nobody waits for a person who
 *    no longer exists; the past `viewing_requests` rows stay (a protected table), already anonymised through the profile;
 *  - reviews: kept as published, with rating and text. The author is already shown as "Deleted user" (first word of the
 *    anonymised display name) and the row is only reachable through the anonymised account. Averages therefore do not
 *    move when someone erases their account; an Admin can still hide a review whose text names a third party;
 *  - walk-in queue labels: not linked to any account (a first name a maintainer typed), so there is nothing to erase.
 */
export const engagementPrivacyHook: PrivacyHook = {
  name: 'engagement',

  async erase(trx, { userId }) {
    await trx('vacancy_alerts')
      .where({ user_id: userId })
      .update({
        is_active: false,
        deleted_at: trx.raw('COALESCE(deleted_at, now())'),
        area_id: null,
        center_lat: null,
        center_lng: null,
        radius_km: null,
        rent_min: null,
        rent_max: null,
        currency_id: null,
        category_id: null,
      });
    const cancelled = (await trx('viewing_requests')
      .where({ client_id: userId, status: 'accepted' })
      .whereNotNull('session_id')
      .whereRaw('requested_for > now()')
      .update({ status: 'cancelled', cancelled_by: userId, cancelled_at: trx.fn.now(), cancel_reason: 'client' })
      .returning('id')) as Array<{ id: string }>;
    if (cancelled.length > 0) {
      await trx('viewing_queue_entries')
        .whereIn('viewing_request_id', cancelled.map((r) => r.id))
        .where({ status: 'waiting' })
        .update({ status: 'cancelled', finished_at: trx.fn.now() });
    }
  },

  async exportSection(trx, userId) {
    const alerts = await trx('vacancy_alerts as a')
      .leftJoin('areas as ar', 'ar.id', 'a.area_id')
      .where('a.user_id', userId)
      .orderBy('a.created_at')
      .select('a.id', 'ar.name as area', 'a.center_lat', 'a.center_lng', 'a.radius_km', 'a.rent_min', 'a.rent_max', 'a.is_active', 'a.deleted_at', 'a.created_at');
    const reviews = await trx('building_reviews as r')
      .join('buildings as b', 'b.id', 'r.building_id')
      .where('r.author_id', userId)
      .orderBy('r.created_at')
      .select('r.id', 'b.name as building', 'r.rating', 'r.body', 'r.status', 'r.created_at', 'r.edited_at');
    const bookings = await trx('viewing_requests as v')
      .join('viewing_queue_entries as e', 'e.viewing_request_id', 'v.id')
      .join('space_types as st', 'st.id', 'v.space_type_id')
      .join('buildings as b', 'b.id', 'st.building_id')
      .where('v.client_id', userId)
      .orderBy('v.requested_for')
      .select('v.id as viewing_id', 'b.name as building', 'st.name as space_type', 'v.requested_for as slot_start', 'v.status as request_status', 'e.status as queue_status', 'e.arrived_at');
    return { vacancyAlerts: alerts, reviews, bookedViewings: bookings };
  },
};
