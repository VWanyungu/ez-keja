import { AdEntityPage } from '@/components/ads/AdEntityPage';
import { ProviderForm } from '@/components/ads/ProviderForm';
import { useAreas } from '@/hooks/queries/use-reference';
import { useLanguage } from '@/hooks/use-language';
import type { AdProvider } from '@/types/ads';

/** Services-directory providers: create, edit (areas can only be added), activate, pause and end. */
export default function AdProvidersPage() {
  const { t } = useLanguage();
  const areas = useAreas();
  return (
    <AdEntityPage<AdProvider>
      entity="providers"
      title={t('ads.providers.title')}
      newLabel={t('ads.providers.new')}
      describe={(p) => ({
        name: p.name,
        detail: `${p.phone} · ${p.areaIds.map((id) => areas.data?.find((a) => a.id === id)?.name ?? '').filter(Boolean).join(', ') || t('ads.providers.noAreas')} · ${p.startsOn ?? '–'} → ${p.endsOn ?? '–'}`,
      })}
      blocker={(p) => (!p.startsOn || !p.endsOn ? t('ads.placements.missing') : null)}
      renderForm={(provider, onDone) => <ProviderForm key={provider?.id ?? 'new'} provider={provider} onDone={onDone} />}
    />
  );
}
