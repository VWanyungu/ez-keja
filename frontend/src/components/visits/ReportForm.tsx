import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { INPUT, NativeSelect } from '@/components/assisted-search/fields';
import { Field, TextArea } from '@/components/lister/editor/fields';
import { Button } from '@/components/ui/button';
import { useSubmitReport } from '@/hooks/queries/use-visits';
import { useLanguage } from '@/hooks/use-language';
import { createReportSchema, type ReportInputValues, type ReportValues } from '@/schemas/visits';
import type { MyBuilding } from '@/types/lister';

/** The caretaker's report: this unit type now has vacancies. The count changes at once; a reward needs an agent's confirmation. */
export function ReportForm({ buildings }: { buildings: MyBuilding[] }) {
  const { t } = useLanguage();
  const submit = useSubmitReport();
  const resolver = useMemo(() => zodResolver(createReportSchema(t)), [t]);
  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors },
  } = useForm<ReportInputValues, unknown, ReportValues>({ resolver, defaultValues: { buildingId: buildings.length === 1 ? buildings[0]!.id : '', spaceTypeId: '', vacantCount: '', note: '' } });
  const building = buildings.find((b) => b.id === watch('buildingId'));

  return (
    <form
      onSubmit={handleSubmit((v) => submit.mutate({ spaceTypeId: v.spaceTypeId, vacantCount: v.vacantCount, ...(v.note && { note: v.note }) }, { onSuccess: () => reset({ buildingId: v.buildingId, spaceTypeId: '', vacantCount: '', note: '' }) }))}
      noValidate
      className="flex flex-col gap-5"
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t('visits.report.building')} error={errors.buildingId?.message}>
          {(id) => (
            <NativeSelect id={id} aria-invalid={errors.buildingId ? true : undefined} {...register('buildingId')}>
              <option value="">{t('assistedSearch.form.choose')}</option>
              {buildings.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field label={t('visits.report.spaceType')} error={errors.spaceTypeId?.message}>
          {(id) => (
            <NativeSelect id={id} disabled={!building} aria-invalid={errors.spaceTypeId ? true : undefined} {...register('spaceTypeId')}>
              <option value="">{t('assistedSearch.form.choose')}</option>
              {(building?.spaceTypes ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({t('visits.report.current', { count: s.vacantCount })})
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
      </div>
      <Field label={t('visits.report.count')} hint={t('visits.report.countHint')} error={errors.vacantCount?.message}>
        {(id) => <input id={id} type="number" inputMode="numeric" min={0} className={`${INPUT} w-full sm:w-60`} aria-invalid={errors.vacantCount ? true : undefined} {...register('vacantCount')} />}
      </Field>
      <Field label={t('visits.report.note')} error={errors.note?.message}>
        {(id) => <TextArea id={id} maxLength={500} className="min-h-[72px]" {...register('note')} />}
      </Field>
      <Button type="submit" variant="solid" className="w-fit" disabled={submit.isPending}>
        {t('visits.report.submit')}
      </Button>
    </form>
  );
}
