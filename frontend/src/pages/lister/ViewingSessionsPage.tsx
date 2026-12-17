import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ListerHero } from '@/components/lister/ListerHero';
import { Bezel } from '@/components/lister/Bezel';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorState } from '@/components/shared/ErrorState';
import { LoadingState } from '@/components/shared/LoadingState';
import { Reveal } from '@/components/shared/Reveal';
import { QueueBoard } from '@/components/viewing/QueueBoard';
import { PriorityToggle } from '@/components/viewing/PriorityToggle';
import { SessionForm } from '@/components/viewing/SessionForm';
import { SessionList } from '@/components/viewing/SessionList';
import { useBuildingDetail } from '@/hooks/queries/use-lister';
import { useSession } from '@/hooks/queries/use-session';
import { useManagedSessions } from '@/hooks/queries/use-viewing-queue';
import { useLanguage } from '@/hooks/use-language';

/** A maintainer's viewing sessions for one building: publish windows, set priority, and run the live queue (walk-ins, arrivals, calls). */
export default function ViewingSessionsPage() {
  const { buildingId } = useParams<{ buildingId: string }>();
  const { t } = useLanguage();
  const { user } = useSession();
  const building = useBuildingDetail(buildingId);
  const sessions = useManagedSessions(buildingId);
  const [picked, setPicked] = useState<string | null>(null);

  const list = sessions.data ?? [];
  const selected = list.find((s) => s.id === picked) ?? list[0];
  const canEditPriority = Boolean(user?.roles.some((role) => role === 'admin' || role === 'agent'));

  return (
    <>
      <ListerHero
        title={t('viewingQueue.sessions.title')}
        actions={
          <Link to={`/lister/buildings/${buildingId}`} className="text-sm font-medium text-accent-foreground hover:underline">
            {building.data?.name ?? t('viewingQueue.sessions.backToBuilding')}
          </Link>
        }
      />
      <div className="px-4 pb-24 md:px-10 lg:px-20">
        <div className="mx-auto grid max-w-[1280px] items-start gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
          <div className="flex flex-col gap-6">
            <Reveal>
              <Bezel innerClassName="flex flex-col gap-5 p-6">
                <h2 className="text-xl font-semibold tracking-[-0.01em]">{t('viewingQueue.sessions.new')}</h2>
                {buildingId && <SessionForm buildingId={buildingId} onCreated={() => setPicked(null)} />}
              </Bezel>
            </Reveal>
            <Reveal delay={80}>
              <Bezel innerClassName="flex flex-col gap-5 p-6">
                {buildingId && <PriorityToggle key={String(selected?.priorityEnabled)} buildingId={buildingId} initial={selected?.priorityEnabled ?? false} canEdit={canEditPriority} />}
              </Bezel>
            </Reveal>
            <Reveal delay={160}>
              <Bezel innerClassName="flex flex-col gap-5 p-6">
                <h2 className="text-xl font-semibold tracking-[-0.01em]">{t('viewingQueue.sessions.list')}</h2>
                {sessions.isPending ? (
                  <LoadingState />
                ) : sessions.isError ? (
                  <ErrorState onRetry={() => void sessions.refetch()} />
                ) : list.length === 0 ? (
                  <EmptyState className="py-8" title={t('viewingQueue.sessions.emptyTitle')} description={t('viewingQueue.sessions.emptyBody')} />
                ) : (
                  <SessionList sessions={list} selectedId={selected?.id ?? null} onSelect={setPicked} />
                )}
              </Bezel>
            </Reveal>
          </div>
          <Reveal delay={120}>
            <Bezel innerClassName="p-6">
              {selected ? (
                <QueueBoard key={selected.id} sessionId={selected.id} spaceTypes={(building.data?.spaceTypes ?? []).map((s) => ({ id: s.id, name: s.name }))} />
              ) : (
                <EmptyState className="py-12" title={t('viewingQueue.queue.noSessionTitle')} description={t('viewingQueue.queue.noSessionBody')} />
              )}
            </Bezel>
          </Reveal>
        </div>
      </div>
    </>
  );
}
