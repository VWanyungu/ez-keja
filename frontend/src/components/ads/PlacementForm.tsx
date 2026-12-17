import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { Chip, Field, TextArea } from '@/components/lister/editor/fields';
import { Button } from '@/components/ui/button';
import { FieldInput, NativeSelect } from '@/components/viewing/NativeSelect';
import { useAdList, useSaveAd } from '@/hooks/queries/use-ads';
import { useBuildingSearch } from '@/hooks/queries/use-building-search';
import { useAreas } from '@/hooks/queries/use-reference';
import { useLanguage } from '@/hooks/use-language';
import { placementSchema, toPayload, type PlacementValues } from '@/schemas/ads';
import type { AdPlacement } from '@/types/ads';

// The default monthly prices from the settings seed (featured_price_building_kes and featured_price_provider_kes); the admin can change them per placement.
const DEFAULT_PRICE = { building: '1500', provider: '1000' } as const;

interface PlacementFormProps {
  placement?: AdPlacement;
  onDone: () => void;
}

/**
 * A featured placement: one building or provider, in one area, for a period and a price. The building must be published and in the chosen
 * area; a provider must serve it. The API checks both and refuses overlaps (PLACEMENT_OVERLAP).
 */
export function PlacementForm({ placement, onDone }: PlacementFormProps) {
  const { t } = useLanguage();
  const areas = useAreas();
  const save = useSaveAd('placements');
  const kind = placement ? (placement.buildingId ? 'building' : 'provider') : 'building';
  const form = useForm<PlacementValues>({
    resolver: zodResolver(placementSchema(t)),
    defaultValues: {
      subject: kind,
      subjectId: placement?.buildingId ?? placement?.providerId ?? '',
      areaId: placement?.areaId ?? '',
      startsOn: placement?.startsOn ?? '',
      endsOn: placement?.endsOn ?? '',
      priceKesPerMonth: placement ? String(placement.priceKesPerMonth) : DEFAULT_PRICE[kind],
      freeUntil: placement?.freeUntil ?? '',
      billingReference: placement?.billingReference ?? '',
      notes: placement?.notes ?? '',
    },
  });
  const { errors, dirtyFields } = form.formState;
  const subject = useWatch({ control: form.control, name: 'subject' });
  const areaId = useWatch({ control: form.control, name: 'areaId' });
  // Candidates for a new placement only: buildings of the chosen area (first 50 published ones) or the active providers.
  const buildings = useBuildingSearch({ areaId: areaId || undefined }, 50);
  const providers = useAdList('providers', { status: 'active' });
  const buildingOptions = buildings.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={form.handleSubmit((values) => {
        if (!placement && !values.subjectId) return form.setError('subjectId', { message: t('form.required') });
        const { subject: kindValue, subjectId, ...rest } = values;
        const body = toPayload(rest, placement ? (dirtyFields as Record<string, unknown>) : undefined);
        if (!placement) body[kindValue === 'building' ? 'buildingId' : 'providerId'] = subjectId;
        if (placement && Object.keys(body).length === 0) return onDone();
        save.mutate({ id: placement?.id, values: body }, { onSuccess: onDone });
      })}
    >
      {placement ? (
        <p className="font-medium">{placement.buildingName ?? placement.providerName}</p>
      ) : (
        <div role="group" aria-label={t('ads.form.subject')} className="flex gap-2">
          {(['building', 'provider'] as const).map((k) => (
            <Chip
              key={k}
              selected={subject === k}
              onClick={() => {
                form.setValue('subject', k);
                form.setValue('subjectId', '');
                form.setValue('priceKesPerMonth', DEFAULT_PRICE[k]);
              }}
            >
              {t(`ads.form.subject.${k}` as const)}
            </Chip>
          ))}
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('ads.form.area')} hint={t('ads.form.areaHint')} error={errors.areaId?.message}>
          {(id) => (
            <NativeSelect id={id} aria-invalid={errors.areaId ? true : undefined} {...form.register('areaId')}>
              <option value="">{t('alerts.form.choose')}</option>
              {(areas.data ?? []).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        {!placement && (
          <Field label={subject === 'building' ? t('ads.form.subject.building') : t('ads.form.subject.provider')} error={errors.subjectId?.message}>
            {(id) => (
              <NativeSelect id={id} aria-invalid={errors.subjectId ? true : undefined} {...form.register('subjectId')}>
                <option value="">{t('alerts.form.choose')}</option>
                {subject === 'building'
                  ? buildingOptions.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))
                  : (providers.data?.items ?? []).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
              </NativeSelect>
            )}
          </Field>
        )}
        <Field label={t('ads.form.startsOn')} error={errors.startsOn?.message}>
          {(id) => <FieldInput id={id} type="date" {...form.register('startsOn')} />}
        </Field>
        <Field label={t('ads.form.endsOn')} error={errors.endsOn?.message}>
          {(id) => <FieldInput id={id} type="date" aria-invalid={errors.endsOn ? true : undefined} {...form.register('endsOn')} />}
        </Field>
        <Field label={t('ads.form.pricePerMonth')} error={errors.priceKesPerMonth?.message}>
          {(id) => <FieldInput id={id} type="number" inputMode="numeric" min={0} aria-invalid={errors.priceKesPerMonth ? true : undefined} {...form.register('priceKesPerMonth')} />}
        </Field>
        <Field label={t('ads.form.freeUntil')} hint={t('ads.form.freeUntilHint')}>
          {(id) => <FieldInput id={id} type="date" {...form.register('freeUntil')} />}
        </Field>
        <Field label={t('ads.form.billing')} hint={t('ads.form.billingHint')} className="sm:col-span-2">
          {(id) => <FieldInput id={id} maxLength={200} {...form.register('billingReference')} />}
        </Field>
        <Field label={t('ads.form.notes')} error={errors.notes?.message} className="sm:col-span-2">
          {(id) => <TextArea id={id} maxLength={2000} className="min-h-[72px]" {...form.register('notes')} />}
        </Field>
      </div>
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
