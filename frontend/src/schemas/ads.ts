import { z } from 'zod';
import type { MessageKey } from '@/i18n/messages';
import type { MessageParams } from '@/i18n/translate';
import { normalizePhone } from '@/schemas/auth';

type Translate = (key: MessageKey, params?: MessageParams) => string;

const date = z.string();
const money = (t: Translate) => z.string().refine((v) => v === '' || (/^\d+$/.test(v) && Number(v) <= 100_000_000), t('ads.form.priceInvalid'));

/** Ends on or after the start; both are optional while the ad is a draft (the API asks for them at activation). */
const window = (t: Translate) => (v: { startsOn: string; endsOn: string }, ctx: z.RefinementCtx) => {
  if (v.startsOn && v.endsOn && v.endsOn < v.startsOn) ctx.addIssue({ code: 'custom', path: ['endsOn'], message: t('ads.form.endBeforeStart') });
};

export function campaignSchema(t: Translate) {
  return z
    .object({
      slotId: z.string().min(1, t('form.required')),
      advertiserName: z.string().trim().min(1, t('form.required')).max(150, t('ads.form.tooLong')),
      destinationUrl: z.string().trim().refine((v) => v === '' || /^https:\/\/\S+$/i.test(v), t('ads.form.httpsOnly')),
      language: z.enum(['any', 'en', 'sw']),
      startsOn: date,
      endsOn: date,
      monthlyPriceKes: money(t),
      billingReference: z.string().trim().max(200, t('ads.form.tooLong')),
      notes: z.string().trim().max(2000, t('ads.form.tooLong')),
    })
    .superRefine(window(t));
}
export type CampaignValues = z.infer<ReturnType<typeof campaignSchema>>;

export function placementSchema(t: Translate) {
  return z
    .object({
      subject: z.enum(['building', 'provider']),
      subjectId: z.string(),
      areaId: z.string().min(1, t('form.required')),
      startsOn: date,
      endsOn: date,
      priceKesPerMonth: money(t),
      freeUntil: date,
      billingReference: z.string().trim().max(200, t('ads.form.tooLong')),
      notes: z.string().trim().max(2000, t('ads.form.tooLong')),
    })
    .superRefine(window(t));
}
export type PlacementValues = z.infer<ReturnType<typeof placementSchema>>;

export function providerSchema(t: Translate) {
  return z
    .object({
      name: z.string().trim().min(1, t('form.required')).max(150, t('ads.form.tooLong')),
      categoryId: z.string().min(1, t('form.required')),
      description: z.string().trim().max(1000, t('ads.form.tooLong')),
      phone: z.string().refine((v) => normalizePhone(v) !== null, t('form.phoneInvalid')),
      languages: z.array(z.enum(['en', 'sw'])).min(1, t('ads.form.languageRequired')),
      startsOn: date,
      endsOn: date,
      areaIds: z.array(z.string()),
    })
    .superRefine(window(t));
}
export type ProviderValues = z.infer<ReturnType<typeof providerSchema>>;

const NUMBER_FIELDS = new Set(['monthlyPriceKes', 'priceKesPerMonth']);

/**
 * The API body for a form. On create, blank fields are left out. On edit only the fields the admin changed are sent (`dirty`), and a
 * blank one clears the value: an active ad refuses any field outside its small editable set, even an unchanged one.
 */
export function toPayload(values: Record<string, unknown>, dirty?: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, raw] of Object.entries(values)) {
    if (dirty && !dirty[key]) continue;
    let value: unknown = typeof raw === 'string' ? raw.trim() : raw;
    if (value === '') {
      if (!dirty) continue;
      value = NUMBER_FIELDS.has(key) ? 0 : null;
    } else if (NUMBER_FIELDS.has(key)) value = Number(value);
    else if (key === 'phone') value = normalizePhone(String(value));
    out[key] = value;
  }
  return out;
}
