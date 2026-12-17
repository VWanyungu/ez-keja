import { z } from 'zod';
import type { MessageKey } from '@/i18n/messages';
import type { MessageParams } from '@/i18n/translate';
import { toMsisdn, todayNairobi } from '@/lib/kes';

type Translate = (key: MessageKey, params?: MessageParams) => string;

// Limits mirror backend/v1/modules/assisted-search/schemas.ts.
const MAX_KES = 100_000_000;

const money = (t: Translate, min: number) =>
  z.coerce
    .number({ error: t('assistedSearch.form.error.number') })
    .int(t('assistedSearch.form.error.number'))
    .min(min, t('assistedSearch.form.error.min', { min }))
    .max(MAX_KES, t('assistedSearch.form.error.number'));

export function createRequirementsSchema(t: Translate, today = todayNairobi()) {
  return z.object({
    areaId: z.string().min(1, t('form.required')),
    spaceCategoryId: z.string().min(1, t('form.required')),
    budgetKes: money(t, 1000),
    moveInDate: z
      .string()
      .min(1, t('form.required'))
      .refine((v) => v >= today, t('assistedSearch.form.error.datePast')),
    notes: z.string().trim().max(1000, t('assistedSearch.form.error.tooLong', { max: 1000 })),
  });
}
export type RequirementsValues = z.output<ReturnType<typeof createRequirementsSchema>>;
export type RequirementsInputValues = z.input<ReturnType<typeof createRequirementsSchema>>;

/** The M-Pesa number: any common way of writing a Kenyan mobile number. */
export const createPaySchema = (t: Translate) =>
  z.object({
    msisdn: z.string().refine((v) => toMsisdn(v) !== null, t('assistedSearch.form.error.msisdn')),
    accepted: z.boolean().refine((v) => v, t('assistedSearch.terms.mustAccept')),
  });

export function createCandidateSchema(t: Translate) {
  return z.object({
    title: z.string().trim().min(2, t('assistedSearch.form.error.short')).max(120, t('assistedSearch.form.error.tooLong', { max: 120 })),
    addressText: z.string().trim().min(3, t('assistedSearch.form.error.short')).max(300, t('assistedSearch.form.error.tooLong', { max: 300 })),
    rentKes: money(t, 1),
    description: z.string().trim().max(1000, t('assistedSearch.form.error.tooLong', { max: 1000 })),
    landlordName: z.string().trim().max(120, t('assistedSearch.form.error.tooLong', { max: 120 })),
    landlordPhone: z.string().trim().max(30, t('assistedSearch.form.error.tooLong', { max: 30 })),
  });
}
export type CandidateValues = z.output<ReturnType<typeof createCandidateSchema>>;
export type CandidateInputValues = z.input<ReturnType<typeof createCandidateSchema>>;

export function createTimeSchema(t: Translate, today = todayNairobi()) {
  return z.object({
    minutes: z.coerce.number({ error: t('assistedSearch.form.error.number') }).int(t('assistedSearch.form.error.number')).min(1, t('assistedSearch.form.error.number')).max(600, t('assistedSearch.form.error.maxMinutes')),
    workedOn: z.string().min(1, t('form.required')).refine((v) => v <= today, t('assistedSearch.form.error.dateFuture')),
    note: z.string().trim().max(500, t('assistedSearch.form.error.tooLong', { max: 500 })),
  });
}
export type TimeValues = z.output<ReturnType<typeof createTimeSchema>>;
export type TimeInputValues = z.input<ReturnType<typeof createTimeSchema>>;

export function createOutcomeSchema(t: Translate) {
  return z
    .object({ outcome: z.enum(['found', 'nothing_found']), summary: z.string().trim().max(2000, t('assistedSearch.form.error.tooLong', { max: 2000 })) })
    .refine((v) => v.outcome === 'found' || v.summary.length >= 20, { path: ['summary'], message: t('assistedSearch.form.error.summary') });
}
export type OutcomeValues = z.output<ReturnType<typeof createOutcomeSchema>>;

export function createTermsSchema(t: Translate) {
  return z
    .object({
      version: z.string().trim().min(1, t('form.required')).max(40, t('assistedSearch.form.error.tooLong', { max: 40 })),
      priceKes: money(t, 1),
      refundKes: money(t, 1),
      maxViewings: z.coerce.number({ error: t('assistedSearch.form.error.number') }).int().min(1, t('assistedSearch.form.error.number')).max(20, t('assistedSearch.form.error.number')),
      windowDays: z.coerce.number({ error: t('assistedSearch.form.error.number') }).int().min(1, t('assistedSearch.form.error.number')).max(60, t('assistedSearch.form.error.number')),
      bodyEn: z.string().trim().min(20, t('assistedSearch.form.error.short')).max(4000, t('assistedSearch.form.error.tooLong', { max: 4000 })),
      bodySw: z.string().trim().min(20, t('assistedSearch.form.error.short')).max(4000, t('assistedSearch.form.error.tooLong', { max: 4000 })),
    })
    .refine((v) => v.refundKes < v.priceKes, { path: ['refundKes'], message: t('assistedSearch.form.error.refundBelowPrice') });
}
export type TermsValues = z.output<ReturnType<typeof createTermsSchema>>;
export type TermsInputValues = z.input<ReturnType<typeof createTermsSchema>>;
