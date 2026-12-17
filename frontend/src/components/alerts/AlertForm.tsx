import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { Chip, Field } from '@/components/lister/editor/fields';
import { Button } from '@/components/ui/button';
import { FieldInput, NativeSelect } from '@/components/viewing/NativeSelect';
import { PassNotice } from '@/components/viewing/PassNotice';
import { useCreateAlert } from '@/hooks/queries/use-alerts';
import { useAreas, useCategories, useCurrencies } from '@/hooks/queries/use-reference';
import { useLanguage } from '@/hooks/use-language';
import { isPassRequired } from '@/lib/api-errors';
import { categoryName } from '@/lib/format';
import { createAlertSchema, RADIUS_MAX_KM, RADIUS_MIN_KM, toAlertInput, type AlertFormValues } from '@/schemas/alerts';

/** Create a vacancy alert: an area or a radius, an optional category and rent range. A hunter without a pass sees the lock instead of a failure. */
export function AlertForm({ disabled }: { disabled?: boolean }) {
  const { t, language } = useLanguage();
  const areas = useAreas();
  const categories = useCategories();
  const currencies = useCurrencies();
  const create = useCreateAlert();
  const form = useForm<AlertFormValues>({
    resolver: zodResolver(createAlertSchema(t)),
    defaultValues: { where: 'area', areaId: '', radiusKm: '3', categoryId: '', rentMin: '', rentMax: '', currencyId: '' },
  });
  const { errors } = form.formState;
  const where = useWatch({ control: form.control, name: 'where' });
  const kes = currencies.data?.find((c) => c.code === 'KES');

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={form.handleSubmit((values) =>
        create.mutate(toAlertInput({ ...values, currencyId: values.currencyId || kes?.id || '' }, areas.data ?? []), {
          onSuccess: () => form.reset(),
        }),
      )}
    >
      <div role="group" aria-label={t('alerts.form.where')} className="flex flex-wrap gap-2">
        <Chip selected={where === 'area'} onClick={() => form.setValue('where', 'area')}>
          {t('alerts.form.whereArea')}
        </Chip>
        <Chip selected={where === 'radius'} onClick={() => form.setValue('where', 'radius')}>
          {t('alerts.form.whereRadius')}
        </Chip>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={where === 'area' ? t('alerts.form.area') : t('alerts.form.centre')} error={errors.areaId?.message}>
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
        {where === 'radius' && (
          <Field label={t('alerts.form.radius')} hint={t('alerts.form.radiusHint', { min: RADIUS_MIN_KM, max: RADIUS_MAX_KM })} error={errors.radiusKm?.message}>
            {(id) => <FieldInput id={id} type="number" inputMode="decimal" step="0.5" min={RADIUS_MIN_KM} max={RADIUS_MAX_KM} aria-invalid={errors.radiusKm ? true : undefined} {...form.register('radiusKm')} />}
          </Field>
        )}
        <Field label={t('alerts.form.category')}>
          {(id) => (
            <NativeSelect id={id} {...form.register('categoryId')}>
              <option value="">{t('alerts.form.anyCategory')}</option>
              {(categories.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {categoryName(c, language)}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field label={t('alerts.form.currency')}>
          {(id) => (
            <NativeSelect id={id} {...form.register('currencyId')}>
              <option value="">{kes ? kes.code : t('alerts.form.choose')}</option>
              {(currencies.data ?? []).filter((c) => c.id !== kes?.id).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field label={t('alerts.form.rentMin')} error={errors.rentMin?.message}>
          {(id) => <FieldInput id={id} type="number" inputMode="numeric" min={0} aria-invalid={errors.rentMin ? true : undefined} {...form.register('rentMin')} />}
        </Field>
        <Field label={t('alerts.form.rentMax')} error={errors.rentMax?.message}>
          {(id) => <FieldInput id={id} type="number" inputMode="numeric" min={0} aria-invalid={errors.rentMax ? true : undefined} {...form.register('rentMax')} />}
        </Field>
      </div>
      {create.isError && isPassRequired(create.error) && <PassNotice message={t('alerts.pass')} />}
      <Button type="submit" variant="solid" className="w-fit px-6 py-2.5" disabled={disabled || create.isPending}>
        {create.isPending ? t('alerts.form.saving') : t('alerts.form.save')}
      </Button>
    </form>
  );
}
