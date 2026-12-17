import { AdEntityPage } from '@/components/ads/AdEntityPage';
import { CampaignForm } from '@/components/ads/CampaignForm';
import { useAdSlots } from '@/hooks/queries/use-ads';
import { useLanguage } from '@/hooks/use-language';
import type { AdCampaign } from '@/types/ads';

/** Banner campaigns: create, edit, activate, pause and end. A draft without an image and a link cannot be activated. */
export default function AdCampaignsPage() {
  const { t } = useLanguage();
  const slots = useAdSlots();
  return (
    <AdEntityPage<AdCampaign>
      entity="campaigns"
      title={t('ads.campaigns.title')}
      newLabel={t('ads.campaigns.new')}
      describe={(c) => ({
        name: c.advertiserName,
        detail: `${slots.data?.find((s) => s.id === c.slotId)?.name ?? c.slotCode} · ${c.startsOn ?? '–'} → ${c.endsOn ?? '–'} · KES ${c.monthlyPriceKes}`,
      })}
      blocker={(c) => (!c.imageFileId || !c.destinationUrl ? t('ads.campaigns.missing') : null)}
      renderForm={(campaign, onDone) => <CampaignForm key={campaign?.id ?? 'new'} campaign={campaign} slots={slots.data ?? []} onDone={onDone} />}
    />
  );
}
