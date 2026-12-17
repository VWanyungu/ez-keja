import { FeaturedBadge } from '@/components/ads/FeaturedBadge';
import { useLanguage } from '@/hooks/use-language';
import { cn } from '@/lib/utils';

export interface FeaturedStripProps {
  /** The featured cards (the search page's `featured[]`), already rendered. The strip renders nothing when there are none. */
  children: React.ReactNode;
  /** Number of cards; 0 hides the strip. */
  count: number;
  className?: string;
}

/**
 * The "Featured" strip above page 1 of the search results. It carries the label itself; the cards inside keep their own verification
 * and rent display and are built like ordinary cards (a free viewer sees no vacancy data on them either).
 */
export function FeaturedStrip({ children, count, className }: FeaturedStripProps) {
  const { t } = useLanguage();
  if (count === 0) return null;
  return (
    <section aria-label={t('ads.strip.label')} className={cn('flex flex-col gap-3', className)}>
      <FeaturedBadge label="featured" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
    </section>
  );
}
