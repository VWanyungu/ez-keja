import { RatingStars } from '@/components/reviews/RatingStars';
import { useLanguage } from '@/hooks/use-language';
import { cn } from '@/lib/utils';
import type { CardRating, RatingStar, ReviewSummary } from '@/types/review';

interface RatingSummaryProps {
  /** A building's summary, or just `{ average, count }` as a search card carries it. `average` is null under 3 reviews. */
  summary: ReviewSummary | CardRating;
  /** One line (stars, average, count) for cards; the full block adds the 1 to 5 star distribution when the summary has it. */
  compact?: boolean;
  className?: string;
}

const hasDistribution = (s: ReviewSummary | CardRating): s is ReviewSummary => 'distribution' in s;

/**
 * Stars and count for a building. Under 3 reviews the average is hidden (the API sends null) and only the count shows. With no review at
 * all, a compact summary renders nothing and the full one says there are none yet.
 */
export function RatingSummary({ summary, compact = false, className }: RatingSummaryProps) {
  const { t } = useLanguage();
  const { average, count } = summary;

  if (count === 0) {
    return compact ? null : <p className={cn('text-[15px] text-muted-foreground', className)}>{t('reviews.none')}</p>;
  }
  const countText = t(count === 1 ? 'reviews.countOne' : 'reviews.count', { count });

  if (compact) {
    return (
      <span className={cn('inline-flex items-center gap-1.5 text-sm', className)}>
        {average !== null ? (
          <>
            <RatingStars value={average} />
            <span className="font-medium tabular-nums">{average.toFixed(1)}</span>
          </>
        ) : null}
        <span className="text-muted-foreground">{average !== null ? `(${count})` : countText}</span>
      </span>
    );
  }

  return (
    <div className={cn('flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-8', className)}>
      <div className="flex flex-col gap-1">
        {average !== null ? (
          <>
            <p className="text-5xl font-semibold leading-none tracking-[-0.03em] tabular-nums">{average.toFixed(1)}</p>
            <RatingStars value={average} />
          </>
        ) : (
          <p className="max-w-[14rem] text-sm leading-5 text-muted-foreground">{t('reviews.averageLater')}</p>
        )}
        <p className="text-sm text-muted-foreground">{countText}</p>
      </div>
      {hasDistribution(summary) && (
        <ul className="flex flex-1 flex-col gap-1.5" aria-label={t('reviews.distribution')}>
          {([5, 4, 3, 2, 1] as RatingStar[]).map((star) => {
            const n = summary.distribution[star] ?? 0;
            return (
              <li key={star} className="flex items-center gap-3 text-sm">
                <span className="w-3 tabular-nums">{star}</span>
                <span aria-hidden className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                  <span className="block h-full rounded-full bg-orange" style={{ width: `${(n / count) * 100}%` }} />
                </span>
                <span className="w-8 text-right tabular-nums text-muted-foreground">{n}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
