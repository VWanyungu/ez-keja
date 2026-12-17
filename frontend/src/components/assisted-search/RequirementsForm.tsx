import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { NativeSelect, INPUT } from '@/components/assisted-search/fields';
import { Field, TextArea } from '@/components/lister/editor/fields';
import { ArrowUpRightIcon } from '@/components/lister/verification/icons';
import { Button, ButtonIcon } from '@/components/ui/button';
import { useSaveRequirements } from '@/hooks/queries/use-assisted-search';
import { useAreas, useCategories } from '@/hooks/queries/use-reference';
import { useLanguage } from '@/hooks/use-language';
import { categoryName } from '@/lib/format';
import { createRequirementsSchema, type RequirementsInputValues, type RequirementsValues } from '@/schemas/assisted-search';
import type { Requirements, RequirementsView } from '@/types/assisted-search';

interface RequirementsFormProps {
  /** A draft being edited: saved with PATCH instead of POST. */
  draftId?: string;
  defaults?: Requirements;
  /** Called with the search id once the requirements are saved. */
  onSaved: (saved: { id: string; requirements: RequirementsView }) => void;
}

/** Step one: what the hunter is looking for. Saved as a draft; nothing is charged yet. */
export function RequirementsForm({ draftId, defaults, onSaved }: RequirementsFormProps) {
  const { t, language } = useLanguage();
  const areas = useAreas();
  const categories = useCategories();
  const save = useSaveRequirements(draftId);
  const resolver = useMemo(() => zodResolver(createRequirementsSchema(t)), [t]);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RequirementsInputValues, unknown, RequirementsValues>({
    resolver,
    defaultValues: {
      areaId: defaults?.areaId ?? '',
      spaceCategoryId: defaults?.spaceCategoryId ?? '',
      budgetKes: defaults?.budgetKes ?? '',
      moveInDate: defaults?.moveInDate ?? '',
      notes: defaults?.notes ?? '',
    },
  });

  const submit = (v: RequirementsValues) =>
    save.mutate({ ...v, notes: v.notes || null }, { onSuccess: (saved) => onSaved(saved) });

  return (
    <form onSubmit={handleSubmit(submit)} noValidate className="flex flex-col gap-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t('assistedSearch.form.area')} error={errors.areaId?.message}>
          {(id) => (
            <NativeSelect id={id} aria-invalid={errors.areaId ? true : undefined} {...register('areaId')}>
              <option value="">{t('assistedSearch.form.choose')}</option>
              {(areas.data ?? []).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field label={t('assistedSearch.form.unitType')} error={errors.spaceCategoryId?.message}>
          {(id) => (
            <NativeSelect id={id} aria-invalid={errors.spaceCategoryId ? true : undefined} {...register('spaceCategoryId')}>
              <option value="">{t('assistedSearch.form.choose')}</option>
              {(categories.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {categoryName(c, language)}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field label={t('assistedSearch.form.budget')} hint={t('assistedSearch.form.budgetHint')} error={errors.budgetKes?.message}>
          {(id) => <input id={id} type="number" inputMode="numeric" min={1000} step={500} aria-invalid={errors.budgetKes ? true : undefined} className={`${INPUT} w-full`} {...register('budgetKes')} />}
        </Field>
        <Field label={t('assistedSearch.form.moveIn')} error={errors.moveInDate?.message}>
          {(id) => <input id={id} type="date" aria-invalid={errors.moveInDate ? true : undefined} className={`${INPUT} w-full`} {...register('moveInDate')} />}
        </Field>
      </div>
      <Field label={t('assistedSearch.form.notes')} hint={t('assistedSearch.form.notesHint')} error={errors.notes?.message}>
        {(id) => <TextArea id={id} maxLength={1000} {...register('notes')} />}
      </Field>
      <Button type="submit" variant="solid" size="lg" className="w-full justify-between sm:w-fit sm:min-w-64" disabled={save.isPending}>
        {t('assistedSearch.form.continue')}
        <ButtonIcon>
          <ArrowUpRightIcon />
        </ButtonIcon>
      </Button>
    </form>
  );
}
