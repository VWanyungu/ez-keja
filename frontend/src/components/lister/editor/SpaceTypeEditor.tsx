import { useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm, type DefaultValues } from 'react-hook-form';
import { toast } from 'sonner';
import chevronUpUrl from '@/assets/icons/chevron-up.svg';
import { Button } from '@/components/ui/button';
import { useCreateSpaceType, useRemovePhoto, useRemoveSpaceType, useSpaceTypePhotos, useUpdateSpaceType, useUploadSpaceTypePhoto } from '@/hooks/queries/use-lister';
import { useLanguage } from '@/hooks/use-language';
import { createSpaceTypeSchema, toSpaceTypeInput, type SpaceTypeFormValues } from '@/schemas/lister';
import type { Currency, SpaceCategory } from '@/types/reference';
import type { SpaceType } from '@/types/lister';
import { SaveFirstNote } from './fields';
import { PhotoGrid } from './PhotoGrid';
import { SpaceTypeFields } from './SpaceTypeFields';
import { ExistingVacancy, VacantNow } from './SpaceTypeVacancy';

interface SpaceTypeEditorProps {
  buildingId: string;
  /** Absent while adding a new one. */
  spaceType?: SpaceType;
  categories: SpaceCategory[];
  currencies: Currency[];
  onClose: () => void;
  /** A new space type exists now: keep it open so its photos can be added. */
  onCreated: (id: string) => void;
}

/** A new space type has no rent yet: the box starts empty, so a missing rent is caught instead of saved as zero. */
function toValues(spaceType: SpaceType | undefined, currencies: Currency[]): DefaultValues<SpaceTypeFormValues> {
  if (spaceType) {
    const { name, categoryId, sizeSqm, rentAmount, currencyId, depositAmount, vacantCount } = spaceType;
    return { name, categoryId, sizeSqm, rentAmount, currencyId, depositAmount, vacantCount };
  }
  const currency = currencies.find((c) => c.code === 'KES') ?? currencies[0];
  return { name: '', categoryId: '', sizeSqm: null, currencyId: currency?.id ?? '', depositAmount: 0, vacantCount: 1 };
}

function TypicalPhotos({ spaceTypeId }: { spaceTypeId: string }) {
  const { t } = useLanguage();
  const photos = useSpaceTypePhotos(spaceTypeId);
  const upload = useUploadSpaceTypePhoto(spaceTypeId);
  const remove = useRemovePhoto();
  return (
    <PhotoGrid
      label={t('lister.editor.space.photos')}
      photos={photos.data ?? []}
      onUpload={(file) => upload.mutateAsync(file)}
      onRemove={(id) => remove.mutate(id)}
      removingId={remove.isPending ? remove.variables : null}
    />
  );
}

/** The expanded card of one space type: create or edit it, set how many are vacant, add photos of a typical space. */
export function SpaceTypeEditor({ buildingId, spaceType, categories, currencies, onClose, onCreated }: SpaceTypeEditorProps) {
  const { t } = useLanguage();
  const resolver = useMemo(() => zodResolver(createSpaceTypeSchema(t)), [t]);
  const form = useForm<SpaceTypeFormValues>({ resolver, defaultValues: toValues(spaceType, currencies) });
  const create = useCreateSpaceType(buildingId);
  const update = useUpdateSpaceType(buildingId);
  const remove = useRemoveSpaceType(buildingId);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const saving = create.isPending || update.isPending;

  const save = form.handleSubmit((values) => {
    const input = toSpaceTypeInput(values);
    if (!spaceType) {
      create.mutate({ ...input, vacantCount: values.vacantCount }, { onSuccess: (created) => onCreated(created.id) });
      return;
    }
    update.mutate({ id: spaceType.id, version: spaceType.version, patch: input }, { onSuccess: () => toast.success(t('lister.editor.space.saved')) });
  });

  return (
    <form onSubmit={save} noValidate aria-label={spaceType?.name ?? t('lister.editor.space.new')} className="flex flex-col gap-6 rounded-3xl bg-tint/40 p-5 shadow-panel md:p-6">
      <div className="flex items-center justify-between gap-3">
        <h3 className="min-w-0 truncate text-lg font-semibold tracking-tight">{spaceType?.name ?? t('lister.editor.space.new')}</h3>
        <button
          type="button"
          aria-label={t('lister.editor.space.collapse')}
          onClick={onClose}
          className="flex size-8 shrink-0 items-center justify-center rounded-full transition-colors duration-300 ease-fluid hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <img src={chevronUpUrl} alt="" className="size-4 dark:invert" />
        </button>
      </div>

      <SpaceTypeFields form={form} categories={categories} currencies={currencies} />

      {spaceType ? (
        <ExistingVacancy spaceType={spaceType} buildingId={buildingId} />
      ) : (
        <Controller
          control={form.control}
          name="vacantCount"
          render={({ field }) => (
            <VacantNow value={field.value} onChange={field.onChange} />
          )}
        />
      )}

      {spaceType ? <TypicalPhotos spaceTypeId={spaceType.id} /> : <SaveFirstNote>{t('lister.editor.space.saveFirst')}</SaveFirstNote>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        {spaceType ? (
          confirmingRemove ? (
            <div role="alertdialog" aria-label={t('lister.editor.space.removeConfirm')} className="flex flex-wrap items-center gap-3 text-sm">
              <span>{t('lister.editor.space.removeConfirm')}</span>
              <Button type="button" variant="ghost" className="px-3 py-1.5" onClick={() => setConfirmingRemove(false)}>
                {t('lister.editor.space.keep')}
              </Button>
              <Button type="button" variant="ghost" disabled={remove.isPending} className="px-3 py-1.5 text-destructive hover:bg-destructive/10" onClick={() => remove.mutate(spaceType.id, { onSuccess: onClose })}>
                {t('lister.editor.space.removeYes')}
              </Button>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmingRemove(true)} className="text-sm font-medium text-destructive underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              {t('lister.editor.space.remove')}
            </button>
          )
        ) : (
          <Button type="button" variant="ghost" onClick={onClose} className="px-4 py-2">
            {t('lister.editor.cancel')}
          </Button>
        )}
        <Button type="submit" variant="solid" disabled={saving || (spaceType !== undefined && !form.formState.isDirty)} className="px-6 py-2.5">
          {saving ? t('lister.editor.saving') : spaceType ? t('lister.editor.space.save') : t('lister.editor.space.create')}
        </Button>
      </div>
    </form>
  );
}
