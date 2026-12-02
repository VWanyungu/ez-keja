import { describe, expect, it } from 'vitest';
import { buildChecklist } from './checklist';

const building = { name: 'Mountain View', areaId: 'a1', latitude: -1.3, longitude: 36.6, spaceTypeCount: 2 };
const done = (blockers: string[]) => Object.fromEntries(buildChecklist(building, blockers).items.map((i) => [i.key, i.done]));

describe('buildChecklist', () => {
  it('ticks everything when nothing blocks publishing', () => {
    expect(Object.values(done([])).every(Boolean)).toBe(true);
  });

  it('files each API sentence under its item', () => {
    const blockers = ['needs a cover photo', 'space type "A" needs at least 3 photos (has 2)', 'needs a designated contact'];
    const { items, other } = buildChecklist(building, blockers);
    expect(done(blockers)).toEqual({ details: true, pin: true, photos: false, space: true, spacePhotos: false });
    expect(items.find((i) => i.key === 'photos')?.messages).toEqual(['needs a cover photo']);
    expect(other).toEqual(['needs a designated contact']);
  });

  it('leaves the space type items open while there is no space type', () => {
    const { items } = buildChecklist({ ...building, spaceTypeCount: 0 }, ['needs at least one space type']);
    expect(items.filter((i) => !i.done).map((i) => i.key)).toEqual(['space', 'spacePhotos']);
  });
});
