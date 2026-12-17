import { Link, useLocation } from 'react-router-dom';
import { loginPath } from '@/components/pass/links';
import { Bezel } from '@/components/lister/Bezel';
import { RatingSummary } from '@/components/reviews/RatingSummary';
import { ReviewForm } from '@/components/reviews/ReviewForm';
import { ReviewList } from '@/components/reviews/ReviewList';
import { ErrorState } from '@/components/shared/ErrorState';
import { LoadingState } from '@/components/shared/LoadingState';
import { useSession } from '@/hooks/queries/use-session';
import {
  useBuildingReviews,
  useReportReview,
  useReviewEligibility,
  useSaveReview,
  useWithdrawReview,
} from '@/hooks/queries/use-reviews';
import { useLanguage } from '@/hooks/use-language';

export interface BuildingReviewsProps {
  buildingId: string;
  className?: string;
}

/**
 * The reviews block of a building page: rating summary with distribution, the review list with "Load more" and reporting, and the write
 * or edit form for a reader who completed a viewing (or the reason they cannot review). Mount it on the building page; it fetches by itself.
 */
export function BuildingReviews({ buildingId, className }: BuildingReviewsProps) {
  const { t } = useLanguage();
  const { pathname, search } = useLocation();
  const { user } = useSession();
  const reviews = useBuildingReviews(buildingId);
  const eligibility = useReviewEligibility(buildingId, Boolean(user));
  const save = useSaveReview(buildingId);
  const withdraw = useWithdrawReview(buildingId);
  const report = useReportReview();

  const pages = reviews.data?.pages ?? [];
  const summary = pages[0]?.summary;
  const items = pages.flatMap((page) => page.items);
  const mine = eligibility.data?.reviewId ? items.find((r) => r.id === eligibility.data?.reviewId) : undefined;

  let write: React.ReactNode = null;
  if (!user) {
    write = (
      <p className="text-[15px] leading-6 text-muted-foreground">
        {t('reviews.write.guest')}{' '}
        <Link to={loginPath(`${pathname}${search}`)} className="font-medium text-accent-foreground hover:underline">
          {t('nav.login')}
        </Link>
      </p>
    );
  } else if (eligibility.data) {
    const { canReview, reason, reviewId } = eligibility.data;
    // An author keeps editing an existing review even when the 90-day window has closed, so a known reviewId wins over the reason.
    write =
      canReview || (reviewId && reason === 'NO_COMPLETED_VIEWING') ? (
        <ReviewForm
          key={mine?.id ?? 'new'}
          initial={mine ? { rating: mine.rating, body: mine.body } : undefined}
          pending={save.isPending || withdraw.isPending}
          onSubmit={(input) => save.mutate(input)}
          onWithdraw={reviewId ? () => withdraw.mutate() : undefined}
        />
      ) : (
        <p role="status" className="text-[15px] leading-6 text-muted-foreground">
          {t(`reviews.notEligible.${reason ?? 'NO_COMPLETED_VIEWING'}` as const)}
        </p>
      );
  }

  return (
    <Bezel className={className} innerClassName="flex flex-col gap-6 p-6 md:p-8">
      <h2 className="text-2xl font-semibold tracking-[-0.02em]">{t('reviews.title')}</h2>
      {reviews.isPending ? (
        <LoadingState />
      ) : reviews.isError ? (
        <ErrorState onRetry={() => void reviews.refetch()} />
      ) : (
        <>
          {summary && <RatingSummary summary={summary} />}
          {write}
          {items.length > 0 && (
            <ReviewList
              items={items}
              hasMore={reviews.hasNextPage}
              loadingMore={reviews.isFetchingNextPage}
              onLoadMore={() => void reviews.fetchNextPage()}
              onReport={user ? (reviewId, input) => report.mutateAsync({ reviewId, ...input }) : undefined}
              reportPending={report.isPending}
            />
          )}
        </>
      )}
    </Bezel>
  );
}
