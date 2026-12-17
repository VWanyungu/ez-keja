import { AdEntityPage } from '@/components/ads/AdEntityPage';
import { PlacementForm } from '@/components/ads/PlacementForm';
import { useLanguage } from '@/hooks/use-language';
import type { AdPlacement } from '@/types/ads';

/** Featured placements of buildings and providers: one subject, one area, one period, one price (billed offline). */
export default function AdPlacementsPage() {
  const { t } = useLanguage();
  return (
    <AdEntityPage<AdPlacement>
      entity="placements"
      title={t('ads.placements.title')}
      newLabel={t('ads.placements.new')}
      describe={(p) => ({
        name: `${p.buildingName ?? p.providerName ?? ''} · ${p.areaName}`,
        detail: `${p.startsOn ?? '–'} → ${p.endsOn ?? '–'} · KES ${p.priceKesPerMonth}${p.freeUntil ? ` · ${t('ads.placements.freeUntil', { date: p.freeUntil })}` : ''}`,
      })}
      blocker={(p) => (!p.startsOn || !p.endsOn ? t('ads.placements.missing') : null)}
      renderForm={(placement, onDone) => <PlacementForm key={placement?.id ?? 'new'} placement={placement} onDone={onDone} />}
    />
  );
}
