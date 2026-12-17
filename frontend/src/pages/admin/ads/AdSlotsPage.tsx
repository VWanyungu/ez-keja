import { useState } from 'react';
import { AdsPageShell } from '@/components/ads/AdsPageShell';
import { Field } from '@/components/lister/editor/fields';
import { Bezel } from '@/components/lister/Bezel';
import { ErrorState } from '@/components/shared/ErrorState';
import { LoadingState } from '@/components/shared/LoadingState';
import { Reveal } from '@/components/shared/Reveal';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { FieldInput } from '@/components/viewing/NativeSelect';
import { useAdSlots, useUpdateAdSlot } from '@/hooks/queries/use-ads';
import { useLanguage } from '@/hooks/use-language';
import type { AdSlot } from '@/types/ads';

function SlotRow({ slot }: { slot: AdSlot }) {
  const { t } = useLanguage();
  const update = useUpdateAdSlot();
  const [price, setPrice] = useState(String(slot.listPriceKes));
  const valid = /^\d+$/.test(price);
  return (
    <li className="flex flex-col gap-3 py-5 first:pt-0 last:pb-0 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <p className="font-medium">{slot.name}</p>
        <p className="text-sm text-muted-foreground">{t('ads.slots.size', { width: slot.widthPx, height: slot.heightPx })}</p>
      </div>
      <form
        noValidate
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) update.mutate({ id: slot.id, listPriceKes: Number(price) });
        }}
      >
        <Field label={t('ads.slots.price')} error={valid ? undefined : t('ads.form.priceInvalid')} className="w-40">
          {(id) => <FieldInput id={id} type="number" inputMode="numeric" min={0} value={price} onChange={(e) => setPrice(e.target.value)} aria-invalid={valid ? undefined : true} />}
        </Field>
        <Button type="submit" variant="solid" className="px-5 py-2.5" disabled={update.isPending || !valid || Number(price) === slot.listPriceKes}>
          {t('ads.form.save')}
        </Button>
        <div className="flex items-center gap-2 pb-2.5">
          <Switch aria-label={t('ads.slots.active', { name: slot.name })} checked={slot.isActive} disabled={update.isPending} onCheckedChange={(isActive) => update.mutate({ id: slot.id, isActive })} />
          <span className="text-sm">{slot.isActive ? t('ads.slots.on') : t('ads.slots.off')}</span>
        </div>
      </form>
    </li>
  );
}

/** The three banner slots: list price (a guide for offline quotes) and an on/off switch per slot. */
export default function AdSlotsPage() {
  const { t } = useLanguage();
  const slots = useAdSlots();
  return (
    <AdsPageShell title={t('ads.slots.title')}>
      <Reveal>
        <Bezel innerClassName="p-6 md:p-8">
          {slots.isPending ? <LoadingState /> : slots.isError ? <ErrorState onRetry={() => void slots.refetch()} /> : <ul className="divide-y">{slots.data.map((slot) => <SlotRow key={slot.id} slot={slot} />)}</ul>}
        </Bezel>
      </Reveal>
    </AdsPageShell>
  );
}
