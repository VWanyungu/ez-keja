import type { Knex } from 'knex';
import db from '../../db/knex.js';
import { NAIROBI_TODAY_SQL } from '../../lib/engagement-settings.js';
import { badRequest, notFound } from '../../lib/http-error.js';
import { photoUrls } from '../../lib/photo-urls.js';
import { bump } from './metrics.js';

type Conn = Knex | Knex.Transaction;

export interface BannerView {
  id: string;
  label: 'sponsored';
  image: string;
  width: number;
  height: number;
  alt: string;
}

/** Eligible = status active and today (Nairobi) inside the dates; the nightly job only tidies the status. */
export const ELIGIBLE_CAMPAIGN_SQL = `c.status = 'active' AND ${NAIROBI_TODAY_SQL} BETWEEN c.starts_on AND c.ends_on`;

/**
 * One banner for a slot, or null. Campaigns of the slot and language (`any` matches both) rotate evenly: the one with the
 * fewest impressions today wins, then the lowest id. The impression is counted when served (accepted by the owner).
 */
export async function serveBanner(slot: string, language: 'en' | 'sw', conn: Conn = db): Promise<BannerView | null> {
  const slotRow = (await conn('banner_slots').where({ code: slot }).first('id', 'width_px', 'height_px', 'is_active')) as { id: string; width_px: number; height_px: number; is_active: boolean } | undefined;
  if (!slotRow) throw badRequest('Unknown banner slot.', { code: 'UNKNOWN_SLOT' });
  if (!slotRow.is_active) return null;
  const { rows } = (await conn.raw(
    `SELECT c.id, c.advertiser_name, f.public_id
       FROM ad_campaigns c
       JOIN files f ON f.id = c.image_file_id
       LEFT JOIN ad_daily_metrics m ON m.campaign_id = c.id AND m.metric_date = ${NAIROBI_TODAY_SQL}
      WHERE c.slot_id = ? AND c.language IN (?, 'any') AND ${ELIGIBLE_CAMPAIGN_SQL}
      ORDER BY COALESCE(m.impressions, 0), c.id LIMIT 1`,
    [slotRow.id, language],
  )) as { rows: Array<{ id: string; advertiser_name: string; public_id: string }> };
  const c = rows[0];
  if (!c) return null;
  await bump(conn, { campaign_id: c.id }, 'impressions');
  return { id: c.id, label: 'sponsored', image: photoUrls(c.public_id).full, width: slotRow.width_px, height: slotRow.height_px, alt: c.advertiser_name };
}

/** The click is counted, then the caller redirects to the stored https address. A campaign that is not showing is 404. */
export async function clickBanner(campaignId: string, conn: Conn = db): Promise<string> {
  const row = (await conn('ad_campaigns as c').whereRaw(ELIGIBLE_CAMPAIGN_SQL).where('c.id', campaignId).first('c.destination_url')) as { destination_url: string } | undefined;
  if (!row) throw notFound('Ad not found.', { code: 'AD_NOT_FOUND' });
  await bump(conn, { campaign_id: campaignId }, 'clicks');
  return row.destination_url;
}
