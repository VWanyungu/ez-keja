import { useState } from 'react';
import { bannerClickUrl } from '@/api/ads';
import { FeaturedBadge } from '@/components/ads/FeaturedBadge';
import { useBanner } from '@/hooks/queries/use-ads';
import { useLanguage } from '@/hooks/use-language';
import { cn } from '@/lib/utils';
import type { Banner, BannerSlotCode } from '@/types/ads';

export interface BannerSlotProps {
  /** Which place the banner sits: `home_top` above the search form, `search_inline` once after card 3, `building_detail` below the unit list. */
  slot: BannerSlotCode;
  className?: string;
}

/** The banner itself, for a caller that already has one (and for tests). Needs `label: 'sponsored'` or it renders nothing. */
export function BannerView({ banner, className, onError }: { banner: Banner; className?: string; onError?: () => void }) {
  const { t } = useLanguage();
  if (banner.label !== 'sponsored') return null;
  return (
    <aside aria-label={t('ads.banner.label')} className={cn('flex flex-col items-start gap-1.5', className)}>
      <FeaturedBadge label="sponsored" />
      <a href={bannerClickUrl(banner.id)} target="_blank" rel="sponsored nofollow noopener noreferrer" className="block max-w-full overflow-hidden rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <img src={banner.image} alt={banner.alt} width={banner.width} height={banner.height} loading="lazy" onError={onError} className="h-auto max-w-full" />
      </a>
    </aside>
  );
}

/**
 * A "Sponsored" banner for one slot. It asks the API for one banner in the reader's language, shows it with the label, and takes no space
 * at all while loading, when there is none, or when the image fails. Each fetch counts one impression, so it is fetched once per visit.
 */
export function BannerSlot({ slot, className }: BannerSlotProps) {
  const banner = useBanner(slot);
  const [failed, setFailed] = useState<string | null>(null);
  if (!banner.data || failed === banner.data.id) return null;
  return <BannerView banner={banner.data} className={className} onError={() => setFailed(banner.data!.id)} />;
}
