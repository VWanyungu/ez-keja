import { Pill, type PillProps } from '@/components/lister/Pill';
import { useLanguage } from '@/hooks/use-language';
import type { MessageKey } from '@/i18n/messages';
import type { AssistedStatus } from '@/types/assisted-search';

const TONES: Record<AssistedStatus, PillProps['tone']> = {
  draft: 'neutral',
  awaiting_payment: 'amber',
  paid: 'amber',
  assigned: 'teal',
  searching: 'teal',
  viewings_arranged: 'teal',
  refund_pending: 'amber',
  completed: 'teal',
  refunded: 'neutral',
  cancelled: 'neutral',
};

/** A search's status as coloured text (the app carries no filled badges). */
export function StatusText({ status }: { status: AssistedStatus }) {
  const { t } = useLanguage();
  return <Pill tone={TONES[status]}>{t(`assistedSearch.status.${status}` as MessageKey)}</Pill>;
}
