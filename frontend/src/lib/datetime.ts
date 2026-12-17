import type { Language } from '@/i18n/messages';
import type { ViewingSession } from '@/types/viewing-queue';

const LOCALES: Record<Language, string> = { en: 'en-KE', sw: 'sw-KE' };

/** "Sat, 20 Dec". Times are shown in the visitor's own zone, which for this market is East Africa Time. */
export const formatDay = (iso: string, language: Language) =>
  new Date(iso).toLocaleDateString(LOCALES[language], { weekday: 'short', day: 'numeric', month: 'short' });

/** "10:30" (24 hour). */
export const formatTime = (iso: string, language: Language) =>
  new Date(iso).toLocaleTimeString(LOCALES[language], { hour: '2-digit', minute: '2-digit', hour12: false });

export const formatDayTime = (iso: string, language: Language) => `${formatDay(iso, language)}, ${formatTime(iso, language)}`;

/** The value a `datetime-local` input holds ("2026-12-20T10:30") for an instant, in the visitor's zone. */
export function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** A `datetime-local` value as the ISO instant with a zone the API requires. */
export const fromLocalInput = (value: string) => new Date(value).toISOString();

export const isSameLocalDay = (iso: string, now: Date = new Date()) => new Date(iso).toDateString() === now.toDateString();

export type SessionPhase = 'upcoming' | 'running' | 'ended';

/** Where a session is in time: not started, running, or past its end (its queue can still be finished). */
export function sessionPhase(session: ViewingSession, now: number = Date.now()): SessionPhase {
  if (new Date(session.endsAt).getTime() <= now) return 'ended';
  return new Date(session.startsAt).getTime() > now ? 'upcoming' : 'running';
}
