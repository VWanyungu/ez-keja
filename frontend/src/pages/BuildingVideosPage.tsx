import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { ListerHero } from '@/components/lister/ListerHero';
import { Bezel } from '@/components/lister/Bezel';
import { SectionHeader } from '@/components/lister/editor/fields';
import { EmptyState } from '@/components/shared/EmptyState';
import { Breadcrumb } from '@/components/shared/Breadcrumb';
import { ErrorState } from '@/components/shared/ErrorState';
import { LoadingState } from '@/components/shared/LoadingState';
import { Reveal } from '@/components/shared/Reveal';
import { UploadCard } from '@/components/videos/UploadCard';
import { VideoRow } from '@/components/videos/VideoRow';
import { useBuildingDetail } from '@/hooks/queries/use-lister';
import { useSession } from '@/hooks/queries/use-session';
import { useManagedVideos, useRemoveVideo } from '@/hooks/queries/use-videos';
import { useLanguage } from '@/hooks/use-language';

const STALE_UPLOAD_MS = 60 * 60 * 1000;

/**
 * `/lister/buildings/:buildingId/videos`. Agents and Admins add and remove tours; a landlord only watches them (BR9).
 * The API enforces the same rule, this page only spares the others a form that would be refused.
 */
export default function BuildingVideosPage() {
  const { buildingId = '' } = useParams();
  const { t } = useLanguage();
  const { user } = useSession();
  const building = useBuildingDetail(buildingId);
  const videos = useManagedVideos(buildingId);
  const remove = useRemoveVideo(buildingId);
  const [now] = useState(() => Date.now());

  const isAdmin = user?.roles.includes('admin') ?? false;
  // Mirrors the API (BR9): Admins and agents upload, caretakers and landlords only watch. `agentType` comes with GET /me.
  const agentType = (user as { agentType?: string | null } | null)?.agentType;
  const canEdit = isAdmin || (user?.roles.includes('agent') === true && agentType === 'agent');
  const units = building.data?.spaceTypes.filter((s) => s.removedAt === null) ?? [];
  // What the API counts toward the cap: an upload nobody finished within the hour no longer does.
  const used = videos.data?.filter((v) => ['processing', 'ready'].includes(v.status) || (v.status === 'uploading' && now - Date.parse(v.createdAt) < STALE_UPLOAD_MS)).length ?? 0;

  return (
    <>
      <ListerHero title={t('videos.manage.title')}>
        <Breadcrumb
          items={[
            { label: t('videos.manage.breadcrumbBuildings'), to: '/lister/buildings' },
            { label: building.data?.name ?? '…', to: `/lister/buildings/${buildingId}` },
            { label: t('videos.manage.title') },
          ]}
        />
      </ListerHero>

      <section className="px-4 pb-24 md:px-10 lg:px-20">
        <div className="mx-auto grid max-w-[1280px] gap-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start">
          <Reveal className="min-w-0">
            <Bezel innerClassName="flex flex-col gap-6 p-6 md:p-8">
              <SectionHeader title={t('videos.manage.listTitle')} />
              {!canEdit && user && <p className="-mt-3 text-sm leading-6 text-muted-foreground">{t('videos.manage.readOnly')}</p>}
              {videos.isPending ? (
                <LoadingState />
              ) : videos.isError ? (
                <ErrorState onRetry={() => void videos.refetch()} />
              ) : videos.data.length === 0 ? (
                <EmptyState className="py-8" title={t('videos.manage.empty')} description={t(canEdit ? 'videos.manage.emptyHint' : 'videos.manage.emptyReadOnly')} />
              ) : (
                <ul className="flex flex-col gap-3">
                  {videos.data.map((video) => (
                    <VideoRow
                      key={video.id}
                      video={video}
                      unitName={video.spaceTypeId ? (units.find((s) => s.id === video.spaceTypeId)?.name ?? t('videos.manage.unitGone')) : null}
                      canRemove={canEdit}
                      requireReason={isAdmin}
                      removing={remove.isPending && remove.variables?.id === video.id}
                      onRemove={(reason) => remove.mutate({ id: video.id, reason })}
                    />
                  ))}
                </ul>
              )}
            </Bezel>
          </Reveal>

          {canEdit && (
            <Reveal delay={120} className="order-first lg:order-none lg:sticky lg:top-28">
              <UploadCard buildingId={buildingId} spaceTypes={units} used={used} />
            </Reveal>
          )}
        </div>
      </section>
    </>
  );
}
