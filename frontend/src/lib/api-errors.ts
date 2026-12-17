import { toast } from 'sonner';
import { ApiError } from '@/api/client';
import { en, type MessageKey } from '@/i18n/messages';
import type { MessageParams } from '@/i18n/translate';

type Translate = (key: MessageKey, params?: MessageParams) => string;

/** True for the 403 the entitlement check answers when a pass is needed and the user has none. */
export const isPassRequired = (err: unknown): boolean => err instanceof ApiError && err.status === 403 && err.code === 'PASS_REQUIRED';

/**
 * The text for an API error: the area's own message for its code (`<prefix>.<CODE>` in the message files), else the API's message,
 * else the generic one. Codes stay out of the UI; the message files own the wording in both languages.
 */
export function errorText(t: Translate, prefix: string, err: unknown): string {
  if (err instanceof ApiError) {
    const key = `${prefix}.${err.code ?? ''}`;
    if (key in en) return t(key as MessageKey);
    if (err.message) return err.message;
  }
  return t('error.default');
}

/** A mutation's `onError`: one toast with `errorText`. */
export const toastError = (t: Translate, prefix: string) => (err: unknown) => toast.error(errorText(t, prefix, err));

/** A label for a status the API sends as a plain string: the message `<prefix>.<value>` if there is one, else the raw value. */
export function labelFor(t: Translate, prefix: string, value: string): string {
  const key = `${prefix}.${value}`;
  return key in en ? t(key as MessageKey) : value;
}
