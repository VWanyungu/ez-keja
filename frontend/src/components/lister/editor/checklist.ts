export type ChecklistKey = 'details' | 'pin' | 'photos' | 'space' | 'spacePhotos';

export interface ChecklistItem {
  key: ChecklistKey;
  done: boolean;
  /** The API's own words for what is missing ("space type "A" needs at least 3 photos (has 2)"). */
  messages: string[];
}

interface ChecklistInput {
  name: string;
  areaId: string;
  latitude: number | null;
  longitude: number | null;
  spaceTypeCount: number;
}

const NO_SPACE_TYPE = 'needs at least one space type';

/**
 * The "Ready to publish?" list. The API only returns what blocks publishing, as plain sentences, so each
 * standard item is ticked when none of those sentences is about it. A sentence that matches no item
 * (an unverified lister, a missing contact) comes back in `other` and is shown as it is.
 */
export function buildChecklist(building: ChecklistInput, blockers: string[]) {
  const spacePhotos = blockers.filter((b) => b.startsWith('space type'));
  const space = blockers.filter((b) => b === NO_SPACE_TYPE);
  const photos = blockers.filter((b) => /photo/.test(b) && !spacePhotos.includes(b));
  const claimed = new Set([...spacePhotos, ...space, ...photos]);

  const items: ChecklistItem[] = [
    { key: 'details', done: building.name.trim() !== '' && building.areaId !== '', messages: [] },
    { key: 'pin', done: building.latitude !== null && building.longitude !== null, messages: [] },
    { key: 'photos', done: photos.length === 0, messages: photos },
    { key: 'space', done: building.spaceTypeCount > 0 && space.length === 0, messages: space },
    { key: 'spacePhotos', done: building.spaceTypeCount > 0 && spacePhotos.length === 0, messages: spacePhotos },
  ];
  return { items, other: blockers.filter((b) => !claimed.has(b)) };
}
