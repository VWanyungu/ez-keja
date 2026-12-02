import type { Language } from '@/i18n/messages';
import type { Freshness } from '@/types/lister';

const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;
/** A vacant count confirmed longer ago than this is shown as possibly outdated. */
export const FRESH_DAYS = 7;

export const daysSince = (iso: string, now = Date.now()) => Math.max(0, Math.floor((now - Date.parse(iso)) / MS_PER_DAY));

export function freshnessOf(spaceType: { vacantCount: number; lastConfirmedAt: string }, now = Date.now()): Freshness {
  if (spaceType.vacantCount === 0) return 'not_applicable';
  return daysSince(spaceType.lastConfirmedAt, now) > FRESH_DAYS ? 'may_be_outdated' : 'fresh';
}

/** "2 minutes ago", "yesterday", in the UI language. */
export function timeAgo(iso: string, language: Language, now = Date.now()): string {
  const format = new Intl.RelativeTimeFormat(language, { numeric: 'auto' });
  const minutes = Math.round((Date.parse(iso) - now) / MS_PER_MINUTE);
  if (Math.abs(minutes) < 1) return format.format(0, 'minute');
  if (Math.abs(minutes) < 60) return format.format(minutes, 'minute');
  if (Math.abs(minutes) < 60 * 24) return format.format(Math.round(minutes / 60), 'hour');
  return format.format(Math.round(minutes / (60 * 24)), 'day');
}
