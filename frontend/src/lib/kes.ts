import type { Language } from '@/i18n/messages';

const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const TZ = 'Africa/Nairobi';

/** "KES 1,500". Money is whole shillings everywhere in release 2. */
export const formatKes = (amount: number) => `KES ${number.format(amount)}`;

/** The API sends microseconds; Date only reliably parses milliseconds. A bare `YYYY-MM-DD` is read as a Nairobi calendar day. */
export function parseApiDate(value: string): Date {
  return new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00+03:00` : value.replace(/(\.\d{3})\d+/, '$1'));
}

const locale = (language: Language) => (language === 'sw' ? 'sw-KE' : 'en-KE');

export function formatDate(value: string | null | undefined, language: Language): string {
  if (!value) return '';
  const date = parseApiDate(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(locale(language), { day: 'numeric', month: 'short', year: 'numeric', timeZone: TZ }).format(date);
}

export function formatDateTime(value: string | null | undefined, language: Language): string {
  if (!value) return '';
  const date = parseApiDate(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(locale(language), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: TZ }).format(date);
}

/** Today in Nairobi as `YYYY-MM-DD`, for date inputs. */
export const todayNairobi = (now: Date = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(now);

/** "2 h 30 min". */
export const formatMinutes = (minutes: number) => (minutes >= 60 ? `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}` : `${minutes} min`);

/** A Kenyan mobile number as the M-Pesa prompt wants it (`2547XXXXXXXX`), or null when it is not one. */
export function toMsisdn(input: string): string | null {
  const digits = input.replace(/[\s+()-]/g, '');
  if (/^0[17]\d{8}$/.test(digits)) return `254${digits.slice(1)}`;
  if (/^254[17]\d{8}$/.test(digits)) return digits;
  if (/^[17]\d{8}$/.test(digits)) return `254${digits}`;
  return null;
}
