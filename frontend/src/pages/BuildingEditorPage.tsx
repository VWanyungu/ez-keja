import { useParams } from 'react-router-dom';
import { BuildingEditor } from '@/components/lister/editor/BuildingEditor';
import { ErrorState } from '@/components/shared/ErrorState';
import { LoadingState } from '@/components/shared/LoadingState';
import { useBuildingDetail } from '@/hooks/queries/use-lister';

/** `/lister/buildings/new` creates, `/lister/buildings/:buildingId` edits. */
export default function BuildingEditorPage() {
  const { buildingId } = useParams();
  const building = useBuildingDetail(buildingId);

  if (!buildingId) return <BuildingEditor key="new" />;
  if (building.isPending) return <LoadingState fullPage />;
  if (building.isError) return <ErrorState className="pt-[164px]" onRetry={() => void building.refetch()} />;
  return <BuildingEditor key={building.data.id} building={building.data} />;
}
