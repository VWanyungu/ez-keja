import { z } from 'zod';
import type { MessageKey } from '@/i18n/messages';
import type { MessageParams } from '@/i18n/translate';

type Translate = (key: MessageKey, params?: MessageParams) => string;

const kes = (t: Translate) => z.coerce.number({ error: t('assistedSearch.form.error.number') }).int(t('assistedSearch.form.error.number')).min(1, t('assistedSearch.form.error.number')).max(1_000_000, t('assistedSearch.form.error.number'));

/** Mirrors backend/v1/modules/earnings/schemas.ts: receipt 6 to 30 letters and digits, paid time not in the future. */
export function createPayoutSchema(t: Translate, now: () => number = Date.now) {
  return z.object({
    amountKes: kes(t),
    mpesaReceipt: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9]{6,30}$/, t('earnings.form.error.receipt')),
    paidAt: z
      .string()
      .min(1, t('form.required'))
      .refine((v) => new Date(v).getTime() <= now() + 5 * 60_000, t('earnings.form.error.future')),
    note: z.string().trim().max(500, t('assistedSearch.form.error.tooLong', { max: 500 })),
  });
}
export type PayoutValues = z.output<ReturnType<typeof createPayoutSchema>>;
export type PayoutInputValues = z.input<ReturnType<typeof createPayoutSchema>>;

export function createAdjustmentSchema(t: Translate) {
  return z.object({
    amountKes: z.coerce
      .number({ error: t('assistedSearch.form.error.number') })
      .int(t('assistedSearch.form.error.number'))
      .min(-1_000_000, t('assistedSearch.form.error.number'))
      .max(1_000_000, t('assistedSearch.form.error.number'))
      .refine((v) => v !== 0, t('earnings.form.error.zero')),
    note: z.string().trim().min(3, t('assistedSearch.form.error.short')).max(500, t('assistedSearch.form.error.tooLong', { max: 500 })),
  });
}
export type AdjustmentValues = z.output<ReturnType<typeof createAdjustmentSchema>>;
export type AdjustmentInputValues = z.input<ReturnType<typeof createAdjustmentSchema>>;
