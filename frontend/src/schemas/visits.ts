import { z } from 'zod';
import type { MessageKey } from '@/i18n/messages';
import type { MessageParams } from '@/i18n/translate';
import { todayNairobi } from '@/lib/kes';

type Translate = (key: MessageKey, params?: MessageParams) => string;

export function createReportSchema(t: Translate) {
  return z.object({
    buildingId: z.string().min(1, t('form.required')),
    spaceTypeId: z.string().min(1, t('form.required')),
    vacantCount: z.coerce.number({ error: t('assistedSearch.form.error.number') }).int(t('assistedSearch.form.error.number')).min(0, t('assistedSearch.form.error.number')).max(1_000_000, t('assistedSearch.form.error.number')),
    note: z.string().trim().max(500, t('assistedSearch.form.error.tooLong', { max: 500 })),
  });
}
export type ReportValues = z.output<ReturnType<typeof createReportSchema>>;
export type ReportInputValues = z.input<ReturnType<typeof createReportSchema>>;

export function createConsentSchema(t: Translate, today = todayNairobi()) {
  return z.object({ agreedOn: z.string().min(1, t('form.required')).refine((v) => v <= today, t('assistedSearch.form.error.dateFuture')) });
}
export type ConsentValues = z.output<ReturnType<typeof createConsentSchema>>;

/** The landlord agreed on a day, not at a minute: noon Nairobi time, or now when that day is today and noon has not come yet. */
export function agreedAtIso(day: string, now: Date = new Date()): string {
  const noon = new Date(`${day}T12:00:00+03:00`);
  return (noon > now ? now : noon).toISOString();
}
