import { useCallback } from 'react';
import { toast } from 'sonner';
import { ApiError } from '@/api/client';
import { useLanguage } from '@/hooks/use-language';
import { en, type MessageKey } from '@/i18n/messages';

/** The text for an API failure: our own wording for a known machine code (en and sw), else the server's message, else the generic one. */
export function useErrorMessage() {
  const { t } = useLanguage();
  return useCallback(
    (err: unknown) => {
      if (!(err instanceof ApiError)) return t('error.default');
      const key = `assistedSearch.err.${err.code}` as MessageKey;
      return err.code && key in en ? t(key) : err.message || t('error.default');
    },
    [t],
  );
}

/** `onError` for a mutation: a Sonner toast with that text. */
export function useReportError() {
  const message = useErrorMessage();
  return useCallback((err: unknown) => toast.error(message(err)), [message]);
}
