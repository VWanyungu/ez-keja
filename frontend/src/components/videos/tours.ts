import type { VideoTour } from '@/types/videos';

/** A unit page's view of the tours: this unit's first, then the building's own. Stable inside each group. */
export function toursForUnit(videos: VideoTour[], unitId: string): VideoTour[] {
  const own = videos.filter((v) => v.unitId === unitId);
  const building = videos.filter((v) => v.unitId === null);
  return [...own, ...building];
}
