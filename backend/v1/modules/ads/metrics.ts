import type { Knex } from 'knex';
import db from '../../db/knex.js';
import { NAIROBI_TODAY_SQL } from '../../lib/engagement-settings.js';
import { notFound } from '../../lib/http-error.js';
import type { ReportQuery } from './schemas.js';

type Conn = Knex | Knex.Transaction;
export type MetricColumn = 'impressions' | 'clicks' | 'phone_taps';
export type MetricSubject = { campaign_id: string } | { provider_id: string } | { placement_id: string };

/** Today in Africa/Nairobi (Kenya has no DST), as `YYYY-MM-DD`. */
export async function nairobiToday(conn: Conn = db): Promise<string> {
  const { rows } = (await conn.raw(`SELECT ${NAIROBI_TODAY_SQL}::text AS d`)) as { rows: Array<{ d: string }> };
  return rows[0]!.d;
}

/**
 * One atomic upsert per count (`n = n + 1`), so concurrent hits never lose a count. There is no user or IP column
 * (BR-024): a count is only a count. The conflict target repeats the partial-index predicate, as the design requires.
 */
export async function bump(conn: Conn, subject: MetricSubject, column: MetricColumn, by = 1): Promise<void> {
  const [col] = Object.keys(subject) as Array<'campaign_id' | 'provider_id' | 'placement_id'>;
  await conn.raw(
    `INSERT INTO ad_daily_metrics (${col}, metric_date, ${column})
     VALUES (?, ${NAIROBI_TODAY_SQL}, ?)
     ON CONFLICT (${col}, metric_date) WHERE ${col} IS NOT NULL
     DO UPDATE SET ${column} = ad_daily_metrics.${column} + EXCLUDED.${column}`,
    [(subject as Record<string, string>)[col!]!, by],
  );
}

export interface ReportRow {
  id: string;
  name: string;
  status: string;
  impressions: number;
  clicks: number;
  phoneTaps: number;
  /** Clicks per impression to two decimals of a percent; null when nothing was shown. */
  ctrPercent: number | null;
}

export interface AdReport {
  type: ReportQuery['type'];
  from: string;
  to: string;
  rows: ReportRow[];
  totals: { impressions: number; clicks: number; phoneTaps: number };
}

const SUBJECTS = {
  campaign: { table: 'ad_campaigns', col: 'campaign_id', name: 'x.advertiser_name', join: '' },
  provider: { table: 'service_providers', col: 'provider_id', name: 'x.name', join: '' },
  placement: {
    table: 'featured_placements',
    col: 'placement_id',
    name: "COALESCE(bl.name, sp.name) || ' / ' || ar.name",
    join: 'LEFT JOIN buildings bl ON bl.id = x.building_id LEFT JOIN service_providers sp ON sp.id = x.provider_id JOIN areas ar ON ar.id = x.area_id',
  },
} as const;

export const ctr = (clicks: number, impressions: number): number | null => (impressions > 0 ? Math.round((clicks / impressions) * 10_000) / 100 : null);

/** Zero rows are returned for subjects with no activity (FR-ADV-009); drafts are left out of an all-subjects report. */
export async function adReport(q: ReportQuery, conn: Conn = db): Promise<AdReport> {
  const s = SUBJECTS[q.type];
  const sql = `SELECT x.id, ${s.name} AS name, x.status,
       COALESCE(sum(m.impressions), 0)::int AS impressions, COALESCE(sum(m.clicks), 0)::int AS clicks, COALESCE(sum(m.phone_taps), 0)::int AS phone_taps
     FROM ${s.table} x ${s.join}
     LEFT JOIN ad_daily_metrics m ON m.${s.col} = x.id AND m.metric_date BETWEEN ?::date AND ?::date
     WHERE ${q.id ? 'x.id = ?' : "x.status <> 'draft'"}
     GROUP BY 1, 2, 3 ORDER BY 2, 1`;
  const { rows } = (await conn.raw(sql, q.id ? [q.from, q.to, q.id] : [q.from, q.to])) as {
    rows: Array<{ id: string; name: string; status: string; impressions: number; clicks: number; phone_taps: number }>;
  };
  if (q.id && rows.length === 0) throw notFound('Nothing to report on: unknown id.', { code: 'AD_NOT_FOUND' });
  const out = rows.map((r) => ({ id: r.id, name: r.name, status: r.status, impressions: r.impressions, clicks: r.clicks, phoneTaps: r.phone_taps, ctrPercent: ctr(r.clicks, r.impressions) }));
  return {
    type: q.type,
    from: q.from,
    to: q.to,
    rows: out,
    totals: out.reduce((t, r) => ({ impressions: t.impressions + r.impressions, clicks: t.clicks + r.clicks, phoneTaps: t.phoneTaps + r.phoneTaps }), { impressions: 0, clicks: 0, phoneTaps: 0 }),
  };
}
