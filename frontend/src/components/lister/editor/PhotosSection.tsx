import { Bezel } from '@/components/lister/Bezel';
import { ErrorState } from '@/components/shared/ErrorState';
import { LoadingState } from '@/components/shared/LoadingState';
import { useBuildingPhotos, useRemovePhoto, useUploadBuildingPhoto } from '@/hooks/queries/use-lister';
import { useLanguage } from '@/hooks/use-language';
import type { BuildingPhotoCategory } from '@/types/lister';
import { SaveFirstNote, SectionHeader } from './fields';
import { PhotoGrid } from './PhotoGrid';

interface PhotosSectionProps {
  /** Photos need a saved building. */
  buildingId?: string;
}

const CATEGORIES = ['cover', 'grounds', 'surroundings'] as const satisfies readonly BuildingPhotoCategory[];

function Grids({ buildingId }: { buildingId: string }) {
  const { t } = useLanguage();
  const photos = useBuildingPhotos(buildingId);
  const upload = useUploadBuildingPhoto(buildingId);
  const remove = useRemovePhoto();

  if (photos.isPending) return <LoadingState />;
  if (photos.isError) return <ErrorState onRetry={() => void photos.refetch()} />;

  const labels = { cover: t('lister.editor.photos.cover'), grounds: t('lister.editor.photos.grounds'), surroundings: t('lister.editor.photos.surroundings') };
  return (
    <div className="flex flex-col gap-8">
      {CATEGORIES.map((category) => (
        <PhotoGrid
          key={category}
          label={labels[category]}
          photos={photos.data.filter((p) => p.category === category)}
          onUpload={(file) => upload.mutateAsync({ category, file })}
          onRemove={(id) => remove.mutate(id)}
          removingId={remove.isPending ? remove.variables : null}
        />
      ))}
    </div>
  );
}

export function PhotosSection({ buildingId }: PhotosSectionProps) {
  const { t } = useLanguage();
  return (
    <Bezel innerClassName="flex flex-col gap-8 p-6 md:p-10">
      <SectionHeader title={t('lister.editor.photos.title')} />
      {buildingId ? <Grids buildingId={buildingId} /> : <SaveFirstNote>{t('lister.editor.saveFirst')}</SaveFirstNote>}
    </Bezel>
  );
}
