import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { AdImageField } from '@/components/ads/AdImageField';
import { Field, TextArea } from '@/components/lister/editor/fields';
import { Button } from '@/components/ui/button';
import { FieldInput, NativeSelect } from '@/components/viewing/NativeSelect';
import { useSaveAd } from '@/hooks/queries/use-ads';
import { useLanguage } from '@/hooks/use-language';
import { campaignSchema, toPayload, type CampaignValues } from '@/schemas/ads';
import type { AdCampaign, AdSlot } from '@/types/ads';

interface CampaignFormProps {
  /** The campaign to edit; leave out to create one. */
  campaign?: AdCampaign;
  slots: AdSlot[];
  onDone: () => void;
}

/** A banner campaign: slot, advertiser, image and https link, language, run dates and the offline billing notes. */
export function CampaignForm({ campaign, slots, onDone }: CampaignFormProps) {
  const { t } = useLanguage();
  const save = useSaveAd('campaigns');
  const [image, setImage] = useState<{ fileId: string; url: string } | null>(null);
  const form = useForm<CampaignValues>({
    resolver: zodResolver(campaignSchema(t)),
    defaultValues: {
      slotId: campaign?.slotId ?? '',
      advertiserName: campaign?.advertiserName ?? '',
      destinationUrl: campaign?.destinationUrl ?? '',
      language: campaign?.language ?? 'any',
      startsOn: campaign?.startsOn ?? '',
      endsOn: campaign?.endsOn ?? '',
      monthlyPriceKes: campaign ? String(campaign.monthlyPriceKes) : '',
      billingReference: campaign?.billingReference ?? '',
      notes: campaign?.notes ?? '',
    },
  });
  const { errors, dirtyFields } = form.formState;
  const slotId = useWatch({ control: form.control, name: 'slotId' });
  const slot = slots.find((s) => s.id === slotId);

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={form.handleSubmit((values) => {
        const body = toPayload(values, campaign ? (dirtyFields as Record<string, unknown>) : undefined);
        if (image) body.imageFileId = image.fileId;
        if (campaign && Object.keys(body).length === 0) return onDone();
        save.mutate({ id: campaign?.id, values: body }, { onSuccess: onDone });
      })}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('ads.form.slot')} error={errors.slotId?.message}>
          {(id) => (
            <NativeSelect id={id} aria-invalid={errors.slotId ? true : undefined} {...form.register('slotId')}>
              <option value="">{t('alerts.form.choose')}</option>
              {slots.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field label={t('ads.form.advertiser')} error={errors.advertiserName?.message}>
          {(id) => <FieldInput id={id} maxLength={150} aria-invalid={errors.advertiserName ? true : undefined} {...form.register('advertiserName')} />}
        </Field>
        <Field label={t('ads.form.link')} hint={t('ads.form.linkHint')} error={errors.destinationUrl?.message} className="sm:col-span-2">
          {(id) => <FieldInput id={id} type="url" inputMode="url" placeholder="https://" aria-invalid={errors.destinationUrl ? true : undefined} {...form.register('destinationUrl')} />}
        </Field>
        <Field label={t('ads.form.language')}>
          {(id) => (
            <NativeSelect id={id} {...form.register('language')}>
              <option value="any">{t('ads.form.langAny')}</option>
              <option value="en">English</option>
              <option value="sw">Kiswahili</option>
            </NativeSelect>
          )}
        </Field>
        <Field label={t('ads.form.monthlyPrice')} error={errors.monthlyPriceKes?.message}>
          {(id) => <FieldInput id={id} type="number" inputMode="numeric" min={0} aria-invalid={errors.monthlyPriceKes ? true : undefined} {...form.register('monthlyPriceKes')} />}
        </Field>
        <Field label={t('ads.form.startsOn')} error={errors.startsOn?.message}>
          {(id) => <FieldInput id={id} type="date" {...form.register('startsOn')} />}
        </Field>
        <Field label={t('ads.form.endsOn')} error={errors.endsOn?.message}>
          {(id) => <FieldInput id={id} type="date" aria-invalid={errors.endsOn ? true : undefined} {...form.register('endsOn')} />}
        </Field>
        <Field label={t('ads.form.billing')} hint={t('ads.form.billingHint')} className="sm:col-span-2">
          {(id) => <FieldInput id={id} maxLength={200} {...form.register('billingReference')} />}
        </Field>
        <Field label={t('ads.form.notes')} error={errors.notes?.message} className="sm:col-span-2">
          {(id) => <TextArea id={id} maxLength={2000} className="min-h-[72px]" {...form.register('notes')} />}
        </Field>
      </div>
      <AdImageField url={image?.url ?? campaign?.imageUrl ?? null} onUploaded={setImage} sizeHint={slot ? `${slot.widthPx} × ${slot.heightPx}` : undefined} />
      <div className="flex gap-3">
        <Button type="submit" variant="solid" className="px-6 py-2.5" disabled={save.isPending}>
          {t('ads.form.save')}
        </Button>
        <Button type="button" variant="ghost" className="px-6 py-2.5" onClick={onDone}>
          {t('reviews.report.cancel')}
        </Button>
      </div>
    </form>
  );
}
