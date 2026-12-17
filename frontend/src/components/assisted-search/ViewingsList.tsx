import { Pill } from '@/components/lister/Pill';
import { Button } from '@/components/ui/button';
import { useFormat } from '@/hooks/use-format';
import { useLanguage } from '@/hooks/use-language';
import type { MessageKey } from '@/i18n/messages';
import type { AssistedViewing, Candidate } from '@/types/assisted-search';

interface ViewingsListProps {
  viewings: AssistedViewing[];
  candidates: Candidate[];
  /** What the row's action does: the hunter cancels, the agent marks done / no-show / cancels. */
  actions?: (viewing: AssistedViewing) => React.ReactNode;
}

/** Viewings in time order with the unit they are for. */
export function ViewingsList({ viewings, candidates, actions }: ViewingsListProps) {
  const { t } = useLanguage();
  const format = useFormat();
  const title = (id: string) => candidates.find((c) => c.id === id)?.title ?? '';
  return (
    <ul className="flex flex-col gap-3">
      {viewings.map((v) => (
        <li key={v.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-2xl bg-muted px-5 py-4">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="truncate font-medium">{title(v.candidateId)}</span>
            <span className="text-sm text-muted-foreground">{format.dateTime(v.scheduledFor)}</span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Pill tone={v.status === 'scheduled' ? 'teal' : v.status === 'done' ? 'neutral' : 'amber'}>{t(`assistedSearch.viewing.${v.status}` as MessageKey)}</Pill>
            {actions?.(v)}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** The hunter's one action on a viewing. */
export function CancelViewingButton({ onClick, pending }: { onClick: () => void; pending: boolean }) {
  const { t } = useLanguage();
  return (
    <Button type="button" variant="soft" disabled={pending} onClick={onClick}>
      {t('assistedSearch.viewing.cancel')}
    </Button>
  );
}
