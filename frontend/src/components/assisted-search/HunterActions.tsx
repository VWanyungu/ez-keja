import { useState } from 'react';
import { ReasonForm } from '@/components/assisted-search/ReasonForm';
import { Button } from '@/components/ui/button';
import { useCancelMySearch, useDisputeSearch } from '@/hooks/queries/use-assisted-search';
import { useLanguage } from '@/hooks/use-language';
import { Notice } from '@/components/assisted-search/fields';
import type { AssistedSearchDetail } from '@/types/assisted-search';

/** The hunter may cancel until the agent starts (the API enforces it) and dispute a completed search within the window. */
const CANCELLABLE = ['draft', 'awaiting_payment', 'paid', 'assigned'];
const DISPUTE_DAYS = 3;

export function HunterActions({ search }: { search: AssistedSearchDetail }) {
  const { t } = useLanguage();
  const cancel = useCancelMySearch(search.id);
  const dispute = useDisputeSearch(search.id);
  const [open, setOpen] = useState<'cancel' | 'dispute' | null>(null);
  const [now] = useState(() => Date.now());

  const canCancel = CANCELLABLE.includes(search.status);
  // The window runs from the close; the API has the last word.
  const canDispute = search.status === 'completed' && !search.disputedAt && (!search.closedAt || now - new Date(search.closedAt).getTime() < DISPUTE_DAYS * 86_400_000);
  if (!canCancel && !canDispute) return null;

  if (open === 'cancel') {
    return (
      <div className="flex flex-col gap-4">
        {(search.status === 'paid' || search.status === 'assigned') && <Notice>{t('assistedSearch.cancel.fullRefund')}</Notice>}
        <ReasonForm label="assistedSearch.cancel.reason" submitLabel="assistedSearch.cancel.confirm" pending={cancel.isPending} onCancel={() => setOpen(null)} onSubmit={(reason) => cancel.mutate(reason, { onSuccess: () => setOpen(null) })} />
      </div>
    );
  }
  if (open === 'dispute') {
    return <ReasonForm label="assistedSearch.dispute.reason" submitLabel="assistedSearch.dispute.confirm" pending={dispute.isPending} onCancel={() => setOpen(null)} onSubmit={(reason) => dispute.mutate(reason, { onSuccess: () => setOpen(null) })} />;
  }
  return (
    <div className="flex flex-wrap gap-3">
      {canCancel && (
        <Button type="button" variant="soft" onClick={() => setOpen('cancel')}>
          {t('assistedSearch.cancel.open')}
        </Button>
      )}
      {canDispute && (
        <Button type="button" variant="soft" onClick={() => setOpen('dispute')}>
          {t('assistedSearch.dispute.open')}
        </Button>
      )}
    </div>
  );
}
