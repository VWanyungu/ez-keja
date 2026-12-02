import pinUrl from '@/assets/icons/pin.svg';
import sealUrl from '@/assets/icons/seal.svg';
import { Bezel } from '@/components/lister/Bezel';
import { useLanguage } from '@/hooks/use-language';
import { formatMoney } from '@/lib/lister';
import type { PhotoUrls, SpaceType } from '@/types/lister';

interface ListingPreviewProps {
  name: string;
  areaName: string;
  cover: PhotoUrls | null;
  spaceTypes: SpaceType[];
  currencyCodes: Record<string, string>;
  verified: boolean;
}

/** "KES 7,000 – 9,500", one range per currency; empty when no space type shows a rent. */
function rentRange(spaceTypes: SpaceType[], currencyCodes: Record<string, string>): string {
  const byCurrency = new Map<string, number[]>();
  for (const s of spaceTypes) {
    if (s.rentMode !== 'fixed' || s.rentAmount === null) continue;
    byCurrency.set(s.currencyId, [...(byCurrency.get(s.currencyId) ?? []), s.rentAmount]);
  }
  return [...byCurrency]
    .map(([currencyId, amounts]) => {
      const code = currencyCodes[currencyId] ?? '';
      const [low, high] = [Math.min(...amounts), Math.max(...amounts)];
      return low === high ? formatMoney(low, code) : `${formatMoney(low, code)} – ${formatMoney(high, '').trim()}`;
    })
    .join(' · ');
}

/** A light copy of the public listing card, drawn from what the lister has typed and uploaded so far. */
export function ListingPreview({ name, areaName, cover, spaceTypes, currencyCodes, verified }: ListingPreviewProps) {
  const { t } = useLanguage();
  const price = rentRange(spaceTypes, currencyCodes);

  return (
    <Bezel innerClassName="flex flex-col gap-5 p-6">
      <div className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold tracking-tight">{t('lister.editor.preview.title')}</h2>
      </div>
      <div className="relative flex h-[300px] flex-col justify-end gap-3 overflow-hidden rounded-3xl bg-foreground p-5 text-white shadow-float">
        {cover ? (
          <img src={cover.medium} alt="" className="absolute inset-0 size-full object-cover" />
        ) : (
          <div aria-hidden className="absolute inset-0 bg-gradient-to-br from-primary-dark to-primary" />
        )}
        <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent via-[60%] to-transparent" />
        <div className="relative flex flex-col gap-1">
          <p className="text-lg font-semibold leading-[26px]">
            {name || t('lister.editor.preview.namePlaceholder')}
            {verified && <img src={sealUrl} alt={t('card.verified')} className="ml-1.5 inline size-[18px] align-[-3px]" />}
          </p>
          <p className="flex items-center gap-1.5 text-[13px] leading-5">
            <img src={pinUrl} alt="" className="size-3.5" />
            {areaName || t('lister.editor.preview.areaPlaceholder')}
          </p>
        </div>
        <p className="relative flex items-baseline gap-1 text-base font-semibold">
          {price ? (
            <>
              <span className="tabular-nums">{price}</span>
              <span className="text-xs font-normal text-white/90">{t('card.perMonth')}</span>
            </>
          ) : (
            t('lister.editor.preview.noRent')
          )}
        </p>
      </div>
    </Bezel>
  );
}
