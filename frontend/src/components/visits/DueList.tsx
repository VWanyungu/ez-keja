import { Link } from 'react-router-dom';
import { Pill } from '@/components/lister/Pill';
import { EmptyState } from '@/components/shared/EmptyState';
import { Button } from '@/components/ui/button';
import { useFormat } from '@/hooks/use-format';
import { useLanguage } from '@/hooks/use-language';
import type { DueBuilding } from '@/types/visits';

const ORDER = { overdue: 0, due: 1, ok: 2 } as const;

/** The agent's assigned buildings, most behind first. A visit is recorded from here. */
export function DueList({ buildings }: { buildings: DueBuilding[] }) {
  const { t } = useLanguage();
  const format = useFormat();
  if (buildings.length === 0) return <EmptyState className="py-8" title={t('visits.due.empty')} description={t('visits.due.emptyBody')} />;
  const sorted = [...buildings].sort((a, b) => ORDER[a.state] - ORDER[b.state] || a.buildingName.localeCompare(b.buildingName));
  return (
    <ul className="flex flex-col gap-3">
      {sorted.map((b) => (
        <li key={b.buildingId} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-2xl bg-muted px-5 py-4">
          <div className="flex min-w-0 flex-col gap-1">
            <span className="font-medium">{b.buildingName}</span>
            <span className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
              <Pill tone={b.state === 'overdue' ? 'red' : b.state === 'due' ? 'amber' : 'teal'}>{t(`visits.due.${b.state}`)}</Pill>
              {b.lastVisitAt ? t('visits.due.last', { date: format.date(b.lastVisitAt) }) : t('visits.due.never')}
            </span>
          </div>
          <Button asChild variant={b.state === 'ok' ? 'soft' : 'solid'}>
            <Link to={`/agent/visits/${b.buildingId}/new`} aria-label={t('visits.due.recordFor', { name: b.buildingName })}>
              {t('visits.due.record')}
            </Link>
          </Button>
        </li>
      ))}
    </ul>
  );
}
