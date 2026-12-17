import { useVideoTours } from '@/hooks/queries/use-videos';
import { useLanguage } from '@/hooks/use-language';
import { cn } from '@/lib/utils';
import type { VideoTour } from '@/types/videos';
import { formatDuration, formatFilmed } from './file-checks';
import { toursForUnit } from './tours';
import { VideoPlayer } from './VideoPlayer';

export interface VideoToursProps {
  /** The building whose tours to show. */
  buildingId: string;
  /**
   * Set on a unit page: shows that unit's tours first, then the building-wide ones, and leaves out the tours of
   * other units. Leave it out on a building page: every tour, in the API's order.
   */
  unitId?: string;
  /** Tours the page already has (the public payload). When given, nothing is fetched. */
  videos?: VideoTour[];
  /** Set false when the host page already has its own heading. Default true. */
  showHeading?: boolean;
  className?: string;
}

/**
 * The public "Video tours" section for a building or unit page. Free for everyone, guests included.
 * It renders nothing while loading, when the call fails, and when there are no ready tours, so a host page needs no condition.
 */
export function VideoTours({ buildingId, unitId, videos, showHeading = true, className }: VideoToursProps) {
  const { t, language } = useLanguage();
  const fetched = useVideoTours(buildingId, videos === undefined);
  const all = videos ?? fetched.data;
  if (!all || all.length === 0) return null;

  const tours = unitId ? toursForUnit(all, unitId) : all;
  if (tours.length === 0) return null;

  return (
    <section aria-labelledby={showHeading ? `video-tours-${buildingId}` : undefined} aria-label={showHeading ? undefined : t('videos.title')} className={cn('flex flex-col gap-5', className)}>
      {showHeading && (
        <h2 id={`video-tours-${buildingId}`} className="text-2xl font-semibold tracking-[-0.02em]">
          {t('videos.title')}
        </h2>
      )}
      <ul className={cn('grid gap-x-6 gap-y-8 sm:grid-cols-2', tours.length === 1 && 'max-w-2xl sm:grid-cols-1')}>
        {tours.map((tour) => {
          const title = tour.title?.trim() || t('videos.untitled');
          const filmed = formatFilmed(tour.recordedAt, language);
          return (
            <li key={tour.id} className="flex min-w-0 flex-col gap-3">
              <VideoPlayer src={tour.url} poster={tour.poster} title={title} durationSeconds={tour.durationSeconds} />
              <div className="flex flex-col gap-0.5 px-1">
                <h3 className="text-[15px] font-medium leading-6">{title}</h3>
                <p className="text-xs text-muted-foreground">
                  {formatDuration(tour.durationSeconds)}
                  {filmed && ` · ${t('videos.filmed', { date: filmed })}`}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
