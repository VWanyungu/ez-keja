import { Link } from 'react-router-dom';
import { ListerHero } from '@/components/lister/ListerHero';
import { Bezel } from '@/components/lister/Bezel';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorState } from '@/components/shared/ErrorState';
import { LoadingState } from '@/components/shared/LoadingState';
import { Reveal } from '@/components/shared/Reveal';
import { Button } from '@/components/ui/button';
import { QueueCard } from '@/components/viewing/QueueCard';
import { useMyViewings, useQueuePosition, useViewingAction } from '@/hooks/queries/use-viewing-queue';
import { useLanguage } from '@/hooks/use-language';
import { formatDayTime, isSameLocalDay } from '@/lib/datetime';
import type { ViewingSummary } from '@/types/viewing-queue';

const CANCELLABLE = new Set(['requested', 'accepted', 'counter_proposed']);

/** Today's place in the queue, for a session booking that is accepted and due today. Shows nothing for a viewing that is not in a queue. */
function TodayQueue({ viewingId }: { viewingId: string }) {
  const position = useQueuePosition(viewingId);
  const data = position.data;
  if (!data || data.sessionId === null || !['waiting', 'called', 'viewed', 'no_show'].includes(data.status)) return null;
  return <QueueCard position={data} className="mt-3" />;
}

function ViewingRow({ viewing }: { viewing: ViewingSummary }) {
  const { t, language } = useLanguage();
  const act = useViewingAction();
  const when = viewing.agreedFor ?? viewing.counterFor ?? viewing.requestedFor;
  const today = viewing.status === 'accepted' && Boolean(viewing.sessionId) && isSameLocalDay(when);
  const act_ = (action: 'cancel' | 'accept-counter' | 'decline-counter') => act.mutate({ viewingId: viewing.id, action });

  return (
    <li className="flex flex-col gap-1 py-5 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link to={`/buildings/${viewing.building.id}`} className="font-medium hover:underline">
            {viewing.building.name}
          </Link>
          <p className="text-sm text-muted-foreground">{viewing.spaceType.name}</p>
        </div>
        <p className="text-sm font-medium text-accent-foreground">{t(`viewingQueue.mine.status.${viewing.status}` as const)}</p>
      </div>
      <p className="text-[15px]">
        {viewing.status === 'counter_proposed'
          ? t('viewingQueue.mine.counter', { when: formatDayTime(viewing.counterFor ?? viewing.requestedFor, language) })
          : formatDayTime(when, language)}
        {viewing.sessionId && <span className="text-muted-foreground"> · {t('viewingQueue.mine.slotBooking')}</span>}
      </p>
      {viewing.status === 'declined' && viewing.cancelReason && <p className="text-sm text-muted-foreground">{viewing.cancelReason}</p>}
      {today && <TodayQueue viewingId={viewing.id} />}
      {CANCELLABLE.has(viewing.status) && (
        <div className="mt-2 flex flex-wrap gap-2">
          {viewing.status === 'counter_proposed' && (
            <>
              <Button variant="solid" className="px-4 py-1.5" disabled={act.isPending} onClick={() => act_('accept-counter')}>
                {t('viewingQueue.mine.acceptCounter')}
              </Button>
              <Button variant="soft" className="px-4 py-1.5" disabled={act.isPending} onClick={() => act_('decline-counter')}>
                {t('viewingQueue.mine.declineCounter')}
              </Button>
            </>
          )}
          {viewing.status !== 'counter_proposed' && (
            <Button variant="soft" className="px-4 py-1.5" disabled={act.isPending} onClick={() => act_('cancel')}>
              {t('viewingQueue.mine.cancel')}
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

/** The hunter's viewing requests and slot bookings, with today's queue position for a booking that is due today. */
export default function ViewingsPage() {
  const { t } = useLanguage();
  const query = useMyViewings();
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <>
      <ListerHero title={t('viewingQueue.mine.title')} />
      <div className="px-4 pb-24 md:px-10 lg:px-20">
        <div className="mx-auto max-w-[840px]">
          <Reveal>
            <Bezel innerClassName="p-6 md:p-8">
              {query.isPending ? (
                <LoadingState />
              ) : query.isError ? (
                <ErrorState onRetry={() => void query.refetch()} />
              ) : items.length === 0 ? (
                <EmptyState
                  title={t('viewingQueue.mine.emptyTitle')}
                  description={t('viewingQueue.mine.emptyBody')}
                  action={
                    <Button asChild variant="solid" className="px-5 py-2">
                      <Link to="/search">{t('viewingQueue.mine.browse')}</Link>
                    </Button>
                  }
                />
              ) : (
                <>
                  <ul className="divide-y">{items.map((viewing) => <ViewingRow key={viewing.id} viewing={viewing} />)}</ul>
                  {query.hasNextPage && (
                    <Button variant="soft" className="mt-6 px-5 py-2" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
                      {t('viewingQueue.mine.more')}
                    </Button>
                  )}
                </>
              )}
            </Bezel>
          </Reveal>
        </div>
      </div>
    </>
  );
}
