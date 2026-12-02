import { z } from 'zod';
import type { MessageKey } from '@/i18n/messages';
import type { MessageParams } from '@/i18n/translate';

type Translate = (key: MessageKey, params?: MessageParams) => string;

export const REGISTER_ROLES = ['client', 'landlord', 'agent'] as const;

// The API's password limits (backend lib/validation.ts); keep the two in step.
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 128;

/**
 * Turns what a person types (0712 345 678, +254712345678, 254712345678) into the E.164 form the API
 * requires, or null when it is empty or not a number. Other countries must already be in +E.164.
 */
export function normalizePhone(raw: string): string | null {
  const value = raw.replace(/[\s-]/g, '');
  const kenyan = /^(?:\+?254|0)([17]\d{8})$/.exec(value);
  if (kenyan) return `+254${kenyan[1]}`;
  return /^\+[1-9]\d{7,14}$/.test(value) ? value : null;
}

/** Built per render because the messages follow the chosen language. */
export function createRegisterSchema(t: Translate) {
  return z.object({
    displayName: z.string().trim().min(1, t('form.required')).max(120, t('form.nameTooLong')),
    email: z.string().trim().pipe(z.email(t('form.emailInvalid'))),
    phone: z.string().refine((value) => value.trim() === '' || normalizePhone(value) !== null, t('form.phoneInvalid')),
    role: z.enum(REGISTER_ROLES),
    language: z.enum(['en', 'sw']),
    password: z.string().min(PASSWORD_MIN, t('form.passwordShort')).max(PASSWORD_MAX, t('form.passwordLong')),
    consent: z.boolean().refine((accepted) => accepted, t('form.consentRequired')),
  });
}

export type RegisterValues = z.infer<ReturnType<typeof createRegisterSchema>>;
