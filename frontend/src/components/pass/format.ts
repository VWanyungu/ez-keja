import type { Language } from '@/i18n/messages';

const MS_PER_DAY = 86_400_000;
const money = new Intl.NumberFormat('en-US');

export const formatKes = (amount: number) => money.format(amount);

/** "29 December 2026" in the UI language. Empty for a value that is not a date. */
export function formatDate(iso: string, language: Language): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(language === 'sw' ? 'sw-KE' : 'en-KE', { day: 'numeric', month: 'long', year: 'numeric' }).format(date);
}

/** Whole days left, rounded up so the last day still reads "1 day left". Never below 0. */
export function daysLeft(expiresAt: string, now: Date = new Date()): number {
  const ms = new Date(expiresAt).getTime() - now.getTime();
  return Number.isNaN(ms) ? 0 : Math.max(0, Math.ceil(ms / MS_PER_DAY));
}

/** 105 seconds as "1:45". */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
