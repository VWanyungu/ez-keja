import chevUrl from '@/assets/icons/chev.svg';
import { ConfirmedLine } from '@/components/lister/ConfirmedLine';
import { useSpaceTypePhotos } from '@/hooks/queries/use-lister';
import { useLanguage } from '@/hooks/use-language';
import { formatMoney } from '@/lib/lister';
import type { SpaceType } from '@/types/lister';
import { daysSince, freshnessOf } from './dates';

interface SpaceTypeRowProps {
  spaceType: SpaceType;
  category: string;
  currencyCode: string;
  onOpen: () => void;
}

/** A collapsed space type: thumbnail, name, vacancy, rent and when the count was last confirmed. */
export function SpaceTypeRow({ spaceType, category, currencyCode, onOpen }: SpaceTypeRowProps) {
  const { t } = useLanguage();
  const photos = useSpaceTypePhotos(spaceType.id);
  const thumb = photos.data?.[0]?.urls.thumb;
  const { name, sizeSqm, vacantCount, rentMode, rentAmount } = spaceType;

  return (
    <button
      type="button"
      aria-expanded={false}
      onClick={onOpen}
      className="flex w-full flex-wrap items-center gap-x-4 gap-y-3 rounded-3xl bg-card p-3 text-left shadow-panel transition-[transform,background-color] duration-500 ease-fluid hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.995]"
    >
      <span className="h-14 w-[72px] shrink-0 overflow-hidden rounded-2xl bg-tint">{thumb && <img src={thumb} alt="" loading="lazy" className="size-full object-cover" />}</span>
      <span className="flex min-w-0 flex-1 basis-40 flex-col gap-0.5">
        <span className="truncate text-[15px] font-semibold">{name}</span>
        <span className="truncate text-xs text-muted-foreground">{[sizeSqm !== null && t('lister.editor.space.size', { size: sizeSqm }), category].filter(Boolean).join(' · ')}</span>
      </span>
      <span className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <span className="text-sm text-muted-foreground">{vacantCount > 0 ? t('lister.editor.space.vacant', { count: vacantCount }) : t('lister.badge.fullyLet')}</span>
        <span className="text-sm font-semibold tabular-nums">{rentMode === 'fixed' && rentAmount !== null ? formatMoney(rentAmount, currencyCode) : t('card.rentOnInterest')}</span>
        {vacantCount > 0 && <ConfirmedLine daysSinceConfirmed={daysSince(spaceType.lastConfirmedAt)} freshness={freshnessOf(spaceType)} />}
      </span>
      <img src={chevUrl} alt="" className="ml-auto size-3.5 shrink-0 dark:invert" />
    </button>
  );
}
