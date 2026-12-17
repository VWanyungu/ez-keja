import { useLanguage } from '@/hooks/use-language';
import { formatDate, formatDateTime } from '@/lib/kes';

/** Date formatters bound to the page language (Nairobi time). */
export function useFormat() {
  const { language } = useLanguage();
  return { date: (v: string | null | undefined) => formatDate(v, language), dateTime: (v: string | null | undefined) => formatDateTime(v, language) };
}
