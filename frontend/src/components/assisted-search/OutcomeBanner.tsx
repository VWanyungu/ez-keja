import { Notice } from '@/components/assisted-search/fields';
import { useFormat } from '@/hooks/use-format';
import { useLanguage } from '@/hooks/use-language';
import { formatKes } from '@/lib/kes';
import type { AssistedSearchSummary } from '@/types/assisted-search';

/** How a closed search ended: found, nothing found (and what comes back), refunded or cancelled. */
export function OutcomeBanner({ search }: { search: AssistedSearchSummary }) {
  const { t } = useLanguage();
  const format = useFormat();
  const { status, refund } = search;

  if (status === 'cancelled') {
    return <Notice>{t('assistedSearch.outcome.cancelled')} {refund && t('assistedSearch.outcome.refundLine', { amount: formatKes(refund.amountKes) })}</Notice>;
  }
  if (status === 'refund_pending') return <Notice tone="warning">{t('assistedSearch.outcome.refundPending')}</Notice>;
  if (status === 'refunded') {
    return (
      <Notice tone="good">
        <p className="font-medium">{t('assistedSearch.outcome.refunded')}</p>
        {refund && <p>{t('assistedSearch.outcome.refundLine', { amount: formatKes(refund.amountKes) })} {refund.refundedAt && t('assistedSearch.outcome.refundedOn', { date: format.date(refund.refundedAt) })}</p>}
        {search.outcomeSummary && <p className="mt-2 whitespace-pre-line">{search.outcomeSummary}</p>}
      </Notice>
    );
  }
  if (status === 'completed') {
    return (
      <Notice tone="good">
        <p className="font-medium">{t(search.outcome === 'nothing_found' ? 'assistedSearch.outcome.nothingFound' : 'assistedSearch.outcome.found')}</p>
        {search.outcomeSummary && <p className="mt-1 whitespace-pre-line">{search.outcomeSummary}</p>}
        {search.disputedAt && <p className="mt-2">{t('assistedSearch.outcome.disputed')}</p>}
      </Notice>
    );
  }
  return null;
}
