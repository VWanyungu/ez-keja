import { useState } from 'react';
import { Link } from 'react-router-dom';
import { StatusText } from '@/components/assisted-search/StatusText';
import { EmptyState } from '@/components/shared/EmptyState';
import { Button } from '@/components/ui/button';
import { useFormat } from '@/hooks/use-format';
import { useLanguage } from '@/hooks/use-language';
import { formatKes } from '@/lib/kes';
import { CLOSED_STATUSES, type AssistedSearchSummary } from '@/types/assisted-search';

interface SearchListProps {
  searches: AssistedSearchSummary[];
  /** Where a row leads: the agent workspace or the admin detail. */
  hrefFor: (id: string) => string;
  hasMore: boolean;
  loadingMore: boolean;
  onMore: () => void;
  emptyTitle: string;
}

/** A list of searches for staff: unit, budget, hunter, status, and when it is due. */
export function SearchList({ searches, hrefFor, hasMore, loadingMore, onMore, emptyTitle }: SearchListProps) {
  const { t } = useLanguage();
  const format = useFormat();
  const [now] = useState(() => Date.now());
  if (searches.length === 0) return <EmptyState className="py-8" title={emptyTitle} />;
  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col gap-3">
        {searches.map((s) => {
          const overdue = s.dueAt && !CLOSED_STATUSES.includes(s.status) && new Date(s.dueAt).getTime() < now;
          return (
            <li key={s.id}>
              <Link to={hrefFor(s.id)} className="flex flex-col gap-2 rounded-2xl bg-muted px-5 py-4 transition-colors duration-500 ease-fluid hover:bg-tint">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                  <span className="font-medium">{s.requirements.areaName} · {s.requirements.spaceCategoryName}</span>
                  <StatusText status={s.status} />
                </div>
                <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
                  <span>{formatKes(s.requirements.budgetKes)}</span>
                  {s.client?.displayName && <span>{s.client.displayName}</span>}
                  {s.agent?.displayName && <span>{t('assistedSearch.list.agent', { name: s.agent.displayName })}</span>}
                  {s.dueAt && <span className={overdue ? 'font-medium text-destructive' : undefined}>{overdue ? t('assistedSearch.list.overdue', { date: format.date(s.dueAt) }) : t('assistedSearch.list.due', { date: format.date(s.dueAt) })}</span>}
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
      {hasMore && (
        <Button type="button" variant="soft" className="w-fit" disabled={loadingMore} onClick={onMore}>
          {t('assistedSearch.list.more')}
        </Button>
      )}
    </div>
  );
}
