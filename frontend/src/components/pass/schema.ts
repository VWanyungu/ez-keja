import { z } from 'zod';
import { normalizePhone } from '@/schemas/auth';
import type { MessageKey } from '@/i18n/messages';
import type { MessageParams } from '@/i18n/translate';

/** M-Pesa runs on Safaricom numbers, so only a Kenyan number is accepted; the API gets the +254 form. */
export const toMsisdn = (raw: string): string | null => {
  const phone = normalizePhone(raw);
  return phone?.startsWith('+254') ? phone : null;
};

export const createPassFormSchema = (t: (key: MessageKey, params?: MessageParams) => string) =>
  z.object({ phone: z.string().refine((value) => toMsisdn(value) !== null, t('pass.form.phoneInvalid')) });

export type PassFormValues = z.infer<ReturnType<typeof createPassFormSchema>>;
