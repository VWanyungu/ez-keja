import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import arrowUrl from '@/assets/icons/arrow-up-right.svg';
import { ListerHero } from '@/components/lister/ListerHero';
import { ErrorState } from '@/components/shared/ErrorState';
import { LoadingState } from '@/components/shared/LoadingState';
import { Reveal } from '@/components/shared/Reveal';
import { Button, ButtonIcon } from '@/components/ui/button';
import {
  useBuildingPhotos,
  useCreateBuilding,
  usePublishBlockers,
  usePublishBuilding,
  useUpdateBuilding,
} from '@/hooks/queries/use-lister';
import { useAreas, useCurrencies } from '@/hooks/queries/use-reference';
import { useSession } from '@/hooks/queries/use-session';
import { useLanguage } from '@/hooks/use-language';
import { createBuildingSchema, toBuildingInput, type BuildingFormValues } from '@/schemas/lister';
import type { Building, BuildingDetail } from '@/types/lister';
import { BuildingDetailsSection } from './BuildingDetailsSection';
import { timeAgo } from './dates';
import { ListingPreview } from './ListingPreview';
import { PhotosSection } from './PhotosSection';
import { PublishPanel } from './PublishPanel';
import { SpaceTypesSection } from './SpaceTypesSection';

const toValues = (building: Building | undefined, managementType: BuildingFormValues['managementType']): BuildingFormValues => ({
  name: building?.name ?? '',
  areaId: building?.areaId ?? '',
  managementType: building?.managementType ?? managementType,
  // Empty until the lister picks (or the details section fills in the signed-in agent).
  managingAgencyName: building?.managingAgencyName ?? '',
  landlordName: building?.landlordName ?? '',
  latitude: building?.latitude ?? null,
  longitude: building?.longitude ?? null,
  description: building?.description ?? '',
});

/** The editor for one building, or for a new one while `building` is absent. Mount it with a key per building. */
export function BuildingEditor({ building }: { building?: BuildingDetail }) {
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const { user } = useSession();
  const areas = useAreas();
  const currencies = useCurrencies();
  const photos = useBuildingPhotos(building?.id);
  const blockers = usePublishBlockers(building?.id);
  const create = useCreateBuilding();
  const update = useUpdateBuilding(building?.id ?? '');
  const publish = usePublishBuilding(building?.id ?? '');

  const resolver = useMemo(() => zodResolver(createBuildingSchema(t)), [t]);
  const form = useForm<BuildingFormValues>({ resolver, defaultValues: toValues(building, user?.roles.includes('agent') ? 'agent' : 'landlord') });
  const { isDirty } = form.formState;
  const name = useWatch({ control: form.control, name: 'name' });
  const areaId = useWatch({ control: form.control, name: 'areaId' });

  if (areas.isPending || currencies.isPending) return <LoadingState fullPage />;
  if (areas.isError || currencies.isError) return <ErrorState onRetry={() => void Promise.all([areas.refetch(), currencies.refetch()])} />;

  /** Saves the form; false when it could not be (the hooks have already shown why). */
  const persist = async (values: BuildingFormValues): Promise<boolean> => {
    const input = toBuildingInput(values);
    if (!input) return false;
    try {
      if (!building) {
        const created = await create.mutateAsync(input);
        toast.success(t('lister.editor.saved'));
        navigate(`/lister/buildings/${created.id}`, { replace: true });
        return true;
      }
      if (isDirty) {
        const saved = await update.mutateAsync({ version: building.version, patch: input });
        form.reset(toValues(saved, values.managementType));
        toast.success(t('lister.editor.saved'));
      }
      return true;
    } catch {
      return false;
    }
  };

  const saveDraft = () => void form.handleSubmit(persist)();
  const publishNow = () =>
    void form.handleSubmit(async (values) => {
      if (!(await persist(values))) return;
      publish.mutate(undefined, { onSuccess: (result) => toast.success(t(result.outcome === 'pending' ? 'lister.editor.publish.pending' : 'lister.editor.publish.done')) });
    })();

  const busy = create.isPending || update.isPending || publish.isPending;
  const canSubmit = Boolean(blockers.data && (blockers.data.canPublish || blockers.data.wouldBePending));
  const area = areas.data.find((a) => a.id === areaId);
  const cover = photos.data?.find((p) => p.category === 'cover') ?? photos.data?.find((p) => p.category === 'grounds');

  return (
    <>
      <ListerHero
        title={name.trim() || t('lister.editor.newTitle')}
        actions={
          <>
            <Button type="button" variant="soft" disabled={busy} onClick={saveDraft} className="px-5 py-3">
              {building && building.status !== 'draft' ? t('lister.editor.saveChanges') : t('lister.editor.saveDraft')}
            </Button>
            {building?.status === 'draft' && (
              <Button type="button" variant="solid" size="lg" disabled={!canSubmit || busy} onClick={publishNow}>
                {blockers.data?.canPublish === false && blockers.data.wouldBePending ? t('lister.editor.submitForVerification') : t('lister.editor.publish')}
                <ButtonIcon>
                  <img src={arrowUrl} alt="" className="size-4" />
                </ButtonIcon>
              </Button>
            )}
          </>
        }
      >
        <p className="-mt-5 text-sm text-muted-foreground">{building ? t('lister.editor.savedAgo', { when: timeAgo(building.updatedAt, language) }) : t('lister.editor.unsaved')}</p>
      </ListerHero>

      <section className="px-4 pb-24 md:px-10 lg:px-20">
        <div className="mx-auto grid max-w-[1280px] gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
          <div className="flex min-w-0 flex-col gap-6">
            <Reveal>
              <BuildingDetailsSection form={form} areas={areas.data} isNew={!building} />
            </Reveal>
            <Reveal>
              <PhotosSection buildingId={building?.id} />
            </Reveal>
            <Reveal>
              <SpaceTypesSection building={building} />
            </Reveal>
          </div>
          <aside aria-label={t('lister.editor.check.title')} className="flex flex-col gap-6 lg:sticky lg:top-28">
            <Reveal delay={120}>
              <ListingPreview
                name={name.trim()}
                areaName={area?.name ?? ''}
                cover={cover?.urls ?? null}
                spaceTypes={building?.spaceTypes ?? []}
                currencyCodes={Object.fromEntries(currencies.data.map((c) => [c.id, c.code]))}
                verified={building?.verificationStatus === 'verified'}
              />
            </Reveal>
            <Reveal delay={200}>
              <PublishPanel building={building} blockers={blockers.data} blockersLoading={blockers.isPending && Boolean(building)} busy={busy} onSave={saveDraft} onPublish={publishNow} />
            </Reveal>
          </aside>
        </div>
      </section>
    </>
  );
}
