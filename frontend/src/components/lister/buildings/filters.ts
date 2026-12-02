import { needsConfirming } from '@/lib/lister';
import type { MyBuilding } from '@/types/lister';

export type BuildingFilter = 'all' | 'confirming' | 'let';

export const parseFilter = (value: string | null): BuildingFilter => (value === 'confirming' || value === 'let' ? value : 'all');

const hasOutdatedRows = (b: MyBuilding) => b.spaceTypes.some(needsConfirming);
/** A building with no space types yet is not "fully let", it is just empty. */
const isFullyLet = (b: MyBuilding) => b.spaceTypes.length > 0 && b.spaceTypes.every((s) => s.vacantCount === 0);

/** How many buildings each chip would show. */
export const countFilters = (buildings: MyBuilding[]) => ({
  all: buildings.length,
  confirming: buildings.filter(hasOutdatedRows).length,
  let: buildings.filter(isFullyLet).length,
});

/** The chip's filter, then the search text against the building and its area name. */
export function filterBuildings(buildings: MyBuilding[], filter: BuildingFilter, query: string, areaName: (areaId: string) => string) {
  const needle = query.trim().toLowerCase();
  return buildings.filter((b) => {
    if (filter === 'confirming' && !hasOutdatedRows(b)) return false;
    if (filter === 'let' && !isFullyLet(b)) return false;
    return !needle || b.name.toLowerCase().includes(needle) || areaName(b.areaId).toLowerCase().includes(needle);
  });
}
