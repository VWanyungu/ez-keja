import { useState } from 'react';
import { ListerHero } from '@/components/lister/ListerHero';
import { Bezel } from '@/components/lister/Bezel';
import { Chip } from '@/components/lister/editor/fields';
import { ModerationRow } from '@/components/reviews/ModerationRow';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorState } from '@/components/shared/ErrorState';
import { LoadingState } from '@/components/shared/LoadingState';
import { Reveal } from '@/components/shared/Reveal';
import { Button } from '@/components/ui/button';
import { useAdminReviews } from '@/hooks/queries/use-reviews';
import { useLanguage } from '@/hooks/use-language';

type Filter = 'all' | 'reported' | 'hidden';

const FILTERS: Array<{ id: Filter; params: { status?: string; reported?: boolean } }> = [
  { id: 'all', params: {} },
  { id: 'reported', params: { reported: true } },
  { id: 'hidden', params: { status: 'hidden' } },
];

/** Admin queue of reviews, those with open reports first. Hide or restore with a reason; every action is audited by the API. */
export default function ReviewModerationPage() {
  const { t } = useLanguage();
  const [filter, setFilter] = useState<Filter>('reported');
  const query = useAdminReviews(FILTERS.find((f) => f.id === filter)!.params);
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <>
      <ListerHero title={t('reviews.admin.title')} />
      <div className="px-4 pb-24 md:px-10 lg:px-20">
        <div className="mx-auto flex max-w-[960px] flex-col gap-6">
          <div role="group" aria-label={t('reviews.admin.filter')} className="flex flex-wrap gap-2">
            {FILTERS.map(({ id }) => (
              <Chip key={id} selected={filter === id} onClick={() => setFilter(id)}>
                {t(`reviews.admin.filters.${id}` as const)}
              </Chip>
            ))}
          </div>
          <Reveal>
            <Bezel innerClassName="p-6 md:p-8">
              {query.isPending ? (
                <LoadingState />
              ) : query.isError ? (
                <ErrorState onRetry={() => void query.refetch()} />
              ) : items.length === 0 ? (
                <EmptyState title={t('reviews.admin.emptyTitle')} description={t('reviews.admin.emptyBody')} />
              ) : (
                <>
                  <ul className="divide-y">{items.map((review) => <ModerationRow key={review.id} review={review} />)}</ul>
                  {query.hasNextPage && (
                    <Button variant="soft" className="mt-6 px-5 py-2" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
                      {t('reviews.more')}
                    </Button>
                  )}
                </>
              )}
            </Bezel>
          </Reveal>
        </div>
      </div>
    </>
  );
}
