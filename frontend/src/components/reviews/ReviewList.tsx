import { useState } from 'react';
import { ReportReviewForm } from '@/components/reviews/ReportReviewForm';
import { RatingStars } from '@/components/reviews/RatingStars';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/hooks/use-language';
import { formatDay } from '@/lib/datetime';
import { cn } from '@/lib/utils';
import type { ReportReason, Review } from '@/types/review';

export interface ReviewListProps {
  items: Review[];
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
  /** When given, every review gets a Report button (leave it out for a guest). The parent sends the report. */
  onReport?: (reviewId: string, input: { reason: ReportReason; comment?: string }) => Promise<unknown> | void;
  reportPending?: boolean;
  className?: string;
}

/** Published reviews of a building, newest first, with "Load more" and an inline report form. Data-agnostic. */
export function ReviewList({ items, hasMore = false, loadingMore = false, onLoadMore, onReport, reportPending = false, className }: ReviewListProps) {
  const { t, language } = useLanguage();
  const [reporting, setReporting] = useState<string | null>(null);

  return (
    <div className={cn('flex flex-col gap-5', className)}>
      <ul className="divide-y">
        {items.map((review) => (
          <li key={review.id} className="flex flex-col gap-2 py-5 first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <RatingStars value={review.rating} />
              <span className="font-medium">{review.author}</span>
              <span className="text-sm text-muted-foreground">
                {formatDay(review.createdAt, language)}
                {review.edited && ` · ${t('reviews.edited')}`}
              </span>
            </div>
            {review.body && <p className="whitespace-pre-line text-[15px] leading-6">{review.body}</p>}
            {onReport && reporting !== review.id && (
              <Button variant="ghost" className="w-fit px-3 py-1 text-xs" onClick={() => setReporting(review.id)}>
                {t('reviews.report.open')}
              </Button>
            )}
            {onReport && reporting === review.id && (
              <ReportReviewForm
                pending={reportPending}
                onCancel={() => setReporting(null)}
                onSubmit={(input) => {
                  void Promise.resolve(onReport(review.id, input)).then(() => setReporting(null), () => undefined);
                }}
              />
            )}
          </li>
        ))}
      </ul>
      {hasMore && (
        <Button variant="soft" className="w-fit px-5 py-2" disabled={loadingMore} onClick={onLoadMore}>
          {t('reviews.more')}
        </Button>
      )}
    </div>
  );
}
