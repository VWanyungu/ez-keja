import type { AdBase, AdLifecycle } from '@/types/ads';

const DAY_MS = 86_400_000;

/** Whole days until an ad's end date (0 on the last day), or null with no end date or once past. Dates are plain `YYYY-MM-DD`. */
export function daysLeft(endsOn: string | null, now: Date = new Date()): number | null {
  if (!endsOn) return null;
  const end = Date.parse(`${endsOn}T23:59:59`);
  const diff = Math.floor((end - now.getTime()) / DAY_MS);
  return diff < 0 ? null : diff;
}

/** True for an active ad whose run ends within 7 days: the admin should renew or let it end. */
export const endingSoon = (ad: Pick<AdBase, 'status' | 'endsOn'>, now?: Date) => {
  const left = ad.status === 'active' ? daysLeft(ad.endsOn, now) : null;
  return left !== null && left <= 7;
};

/** The lifecycle buttons that make sense for a status (the API checks the same table and answers 409 AD_STATE otherwise). */
export const lifecycleFor = (status: AdBase['status']): AdLifecycle[] =>
  status === 'draft' ? ['activate', 'end'] : status === 'active' ? ['pause', 'end'] : status === 'paused' ? ['resume', 'end'] : [];

/** Pause and end need a reason that is kept with the ad (FR-ADV-007). */
export const needsReason = (action: AdLifecycle) => action === 'pause' || action === 'end';

/** The CSV of a report as text. Cells that could be read as formulas by a spreadsheet are prefixed with an apostrophe. */
export function reportToCsv(rows: Array<{ id: string; name: string; status: string; impressions: number; clicks: number; phoneTaps: number; ctrPercent: number | null }>): string {
  const cell = (v: string | number | null) => {
    const text = v === null ? '' : String(v);
    const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const header = ['id', 'name', 'status', 'impressions', 'clicks', 'phone_taps', 'ctr_percent'];
  return [header, ...rows.map((r) => [r.id, r.name, r.status, r.impressions, r.clicks, r.phoneTaps, r.ctrPercent])].map((line) => line.map(cell).join(',')).join('\n');
}
