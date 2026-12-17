import { useMemo, useRef } from 'react';
import { Controller, useWatch, type UseFormReturn } from 'react-hook-form';
import { Bezel } from '@/components/lister/Bezel';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useLanguage } from '@/hooks/use-language';
import type { BuildingFormValues } from '@/schemas/lister';
import type { Area } from '@/types/reference';
import { Chip, FIELD, Field, SELECT_TRIGGER, SectionHeader, TextArea } from './fields';
import { LocationSection, type CoordinatePatch } from './LocationSection';

interface BuildingDetailsSectionProps {
  form: UseFormReturn<BuildingFormValues>;
  areas: Area[];
  /** A new building starts with no location, so it follows the area centre until the lister sets one. */
  isNew: boolean;
}

export function BuildingDetailsSection({ form, areas, isNew }: BuildingDetailsSectionProps) {
  const { t } = useLanguage();
  const { register, control, setValue, formState } = form;
  const { errors, isSubmitted } = formState;
  const [areaId, managementType, latitude, longitude] = useWatch({ control, name: ['areaId', 'managementType', 'latitude', 'longitude'] });
  const locationSet = useRef(false);

  const area = areas.find((a) => a.id === areaId);
  const areaCentre = useMemo(() => (area ? { lat: area.centreLat, lng: area.centreLng } : null), [area]);

  // Any way of setting the location counts: once the lister has, choosing an area no longer moves it.
  const setLocation = (patch: CoordinatePatch) => {
    locationSet.current = true;
    const options = { shouldDirty: true, shouldValidate: isSubmitted };
    if (patch.latitude !== undefined) setValue('latitude', patch.latitude, options);
    if (patch.longitude !== undefined) setValue('longitude', patch.longitude, options);
  };

  const chooseArea = (id: string) => {
    setValue('areaId', id, { shouldDirty: true, shouldValidate: true });
    const next = areas.find((a) => a.id === id);
    if (isNew && next && !locationSet.current) {
      setValue('latitude', next.centreLat, { shouldDirty: true, shouldValidate: isSubmitted });
      setValue('longitude', next.centreLng, { shouldDirty: true, shouldValidate: isSubmitted });
    }
  };

  return (
    <Bezel innerClassName="flex flex-col gap-8 p-6 md:p-10">
      <SectionHeader title={t('lister.editor.building.title')} />

      <div className="grid gap-6 sm:grid-cols-2 sm:gap-x-4">
        <Field label={t('lister.editor.building.name')} error={errors.name?.message}>
          {(id) => <Input id={id} autoComplete="off" aria-invalid={errors.name ? true : undefined} className={FIELD} {...register('name')} />}
        </Field>
        <Field label={t('field.area')} error={errors.areaId?.message}>
          {(id) => (
            <Select value={areaId} onValueChange={chooseArea}>
              <SelectTrigger id={id} aria-invalid={errors.areaId ? true : undefined} className={SELECT_TRIGGER}>
                <SelectValue placeholder={t('lister.editor.building.areaPlaceholder')} />
              </SelectTrigger>
              <SelectContent>
                {areas.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>

        <div className="flex flex-col gap-1.5">
          <span id="managed-by" className="text-sm font-medium">
            {t('lister.editor.building.managedBy')}
          </span>
          <Controller
            control={control}
            name="managementType"
            render={({ field }) => (
              <div role="group" aria-labelledby="managed-by" className="flex gap-2">
                <Chip selected={field.value === 'agent'} onClick={() => field.onChange('agent')}>
                  {t('lister.editor.building.agent')}
                </Chip>
                <Chip selected={field.value === 'landlord'} onClick={() => field.onChange('landlord')}>
                  {t('lister.editor.building.landlord')}
                </Chip>
              </div>
            )}
          />
        </div>
        {managementType === 'agent' && (
          <Field label={t('lister.editor.building.agencyName')} error={errors.managingAgencyName?.message}>
            {(id) => <Input id={id} autoComplete="off" aria-invalid={errors.managingAgencyName ? true : undefined} className={FIELD} {...register('managingAgencyName')} />}
          </Field>
        )}
        {managementType === 'landlord' && (
          <Field label={t('lister.editor.building.landlordName')} error={errors.landlordName?.message}>
            {(id) => <Input id={id} autoComplete="off" className={FIELD} {...register('landlordName')} />}
          </Field>
        )}
      </div>

      <LocationSection latitude={latitude} longitude={longitude} areaCentre={areaCentre} onChange={setLocation} error={errors.latitude?.message ?? errors.longitude?.message} />

      <Field label={t('lister.editor.building.description')} error={errors.description?.message}>
        {(id) => <TextArea id={id} rows={4} aria-invalid={errors.description ? true : undefined} {...register('description')} />}
      </Field>
    </Bezel>
  );
}
