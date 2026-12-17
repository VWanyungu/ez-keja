import { useLanguage } from '@/hooks/use-language';
import { cn } from '@/lib/utils';
import type { PaidLabel } from '@/types/ads';

export interface FeaturedBadgeProps {
  /** The label the server set on the paid item. Without a valid one nothing renders: a paid item is never shown unlabelled. */
  label: PaidLabel | null | undefined;
  className?: string;
}

/**
 * The "Featured" or "Sponsored" mark for a paid item, in the reader's language. Put it on a featured building card, a featured provider
 * card and a featured strip heading. Pass the item's `label` field straight from the API (`'featured'` or `'sponsored'`).
 */
export function FeaturedBadge({ label, className }: FeaturedBadgeProps) {
  const { t } = useLanguage();
  if (label !== 'featured' && label !== 'sponsored') return null;
  return (
    <span className={cn('inline-flex w-fit items-center rounded-full bg-accent px-2.5 py-0.5 text-xs font-semibold uppercase tracking-[0.08em] text-accent-foreground', className)}>
      {t(label === 'featured' ? 'ads.label.featured' : 'ads.label.sponsored')}
    </span>
  );
}
