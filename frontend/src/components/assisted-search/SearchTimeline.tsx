import { CheckIcon } from '@/components/lister/verification/icons';
import { useLanguage } from '@/hooks/use-language';
import type { MessageKey } from '@/i18n/messages';
import { cn } from '@/lib/utils';
import type { AssistedStatus } from '@/types/assisted-search';

const STEPS = ['paid', 'assigned', 'searching', 'viewings', 'outcome'] as const;

/** How many steps are done: the index of the step in progress. */
const PROGRESS: Partial<Record<AssistedStatus, number>> = {
  draft: 0,
  awaiting_payment: 0,
  paid: 1,
  assigned: 2,
  searching: 3,
  viewings_arranged: 4,
  refund_pending: 5,
  completed: 5,
  refunded: 5,
};

/** The hunter's progress as a short vertical list: done, current and still to come. A cancelled search has none. */
export function SearchTimeline({ status }: { status: AssistedStatus }) {
  const { t } = useLanguage();
  const done = PROGRESS[status];
  if (done === undefined) return null;
  const finished = ['completed', 'refunded', 'refund_pending'].includes(status);
  return (
    <ol aria-label={t('assistedSearch.timeline.label')} className="flex flex-col gap-3 sm:flex-row sm:gap-6">
      {STEPS.map((step, i) => {
        const isDone = i < done || (finished && i === done - 1);
        const current = !finished && i === done;
        return (
          <li key={step} aria-current={current ? 'step' : undefined} className="flex items-center gap-3 sm:flex-1 sm:flex-col sm:items-start sm:gap-2">
            <span
              aria-hidden
              className={cn(
                'flex size-6 shrink-0 items-center justify-center rounded-full text-primary-foreground transition-colors duration-500 ease-fluid',
                isDone ? 'bg-primary' : current ? 'bg-primary/30' : 'bg-muted',
              )}
            >
              {isDone && <CheckIcon />}
            </span>
            <span className={cn('text-sm', isDone || current ? 'font-medium text-foreground' : 'text-muted-foreground')}>
              {t(`assistedSearch.timeline.${step}` as MessageKey)}
              {isDone && <span className="sr-only"> ({t('assistedSearch.timeline.done')})</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
