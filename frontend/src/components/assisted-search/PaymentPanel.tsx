import { Notice } from '@/components/assisted-search/fields';
import { TermsPay } from '@/components/assisted-search/TermsPay';
import { useLanguage } from '@/hooks/use-language';
import type { AssistedSearchDetail } from '@/types/assisted-search';

/**
 * The state of the M-Pesa prompt for a search that is awaiting payment. The page polls while it is pending; once it
 * failed or expired the hunter can ask for a new prompt (the terms were already accepted, so only the number is asked for).
 */
export function PaymentPanel({ search, onSent }: { search: AssistedSearchDetail; onSent: () => void }) {
  const { t } = useLanguage();
  const status = search.chargeStatus;

  if (status === 'failed' || status === 'expired') {
    return (
      <div className="flex flex-col gap-5">
        <Notice tone="danger">{t(status === 'failed' ? 'assistedSearch.pay.failed' : 'assistedSearch.pay.expired')}</Notice>
        {search.agreement && <TermsPay searchId={search.id} retry={{ termsId: search.agreement.termsId, priceKes: search.agreement.priceKes }} onPaid={onSent} />}
      </div>
    );
  }
  if (status === 'succeeded') return <Notice tone="good">{t('assistedSearch.pay.confirming')}</Notice>;
  return (
    <div role="status" className="flex items-start gap-4">
      <span aria-hidden className="mt-1 size-5 shrink-0 animate-spin rounded-full border-2 border-border border-t-primary motion-reduce:animate-none" />
      <div className="flex flex-col gap-1">
        <p className="font-medium">{t('assistedSearch.pay.waitingTitle')}</p>
        <p className="text-sm leading-6 text-muted-foreground">{t('assistedSearch.pay.waitingBody')}</p>
      </div>
    </div>
  );
}
