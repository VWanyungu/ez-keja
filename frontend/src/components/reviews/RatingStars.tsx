import { useLanguage } from '@/hooks/use-language';
import { cn } from '@/lib/utils';

const STAR = 'M12 2.5l2.94 6.2 6.56.8-4.82 4.6 1.2 6.7L12 17.6 6.12 20.8l1.2-6.7L2.5 9.5l6.56-.8L12 2.5z';

/** One star, filled orange or a pale muted fill. */
export function StarIcon({ filled, className }: { filled: boolean; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={cn('size-4', filled ? 'fill-orange text-orange' : 'fill-muted text-muted', className)}>
      <path d={STAR} />
    </svg>
  );
}

interface RatingStarsProps {
  /** 0 to 5; a fraction is rounded to the nearest whole star for the picture. */
  value: number;
  className?: string;
}

/** Five stars, filled up to `value`. Announced to screen readers as "4 out of 5 stars". */
export function RatingStars({ value, className }: RatingStarsProps) {
  const { t } = useLanguage();
  const filled = Math.round(value);
  return (
    <span role="img" aria-label={t('reviews.stars', { value })} className={cn('inline-flex items-center gap-0.5', className)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <StarIcon key={n} filled={n <= filled} />
      ))}
    </span>
  );
}
