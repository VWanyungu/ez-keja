import { z } from 'zod';
import type { MessageKey } from '@/i18n/messages';
import type { MessageParams } from '@/i18n/translate';
import { normalizePhone } from './auth';

type Translate = (key: MessageKey, params?: MessageParams) => string;

/** The editable part of the profile; the email is not, because the API has no way to change it. */
export function createProfileSchema(t: Translate) {
  return z.object({
    displayName: z.string().trim().min(1, t('form.required')).max(120, t('form.nameTooLong')),
    phone: z.string().refine((value) => value.trim() === '' || normalizePhone(value) !== null, t('form.phoneInvalid')),
    language: z.enum(['en', 'sw']),
  });
}

export type ProfileValues = z.infer<ReturnType<typeof createProfileSchema>>;
