import { describe, expect, it } from 'bun:test';
import { orderQueue, type QueueItem } from './order.js';

const MIN = 60_000;
const slot = 10 * 60 * MIN; // an arbitrary slot start
const booking = (id: string, slotStart: number, arrivedAt: number): QueueItem => ({ id, kind: 'booking', slotStart, arrivedAt });
const walkIn = (id: string, arrivedAt: number): QueueItem => ({ id, kind: 'walk_in', slotStart: null, arrivedAt });
const ids = (items: QueueItem[]) => items.map((i) => i.id);
const base = { streak: 3, graceMs: 15 * MIN };

describe('orderQueue', () => {
  it('priority off: strict arrival order, id breaks a tie', () => {
    const q = [walkIn('b', slot + 5), booking('a', slot, slot + 5), walkIn('c', slot + 1)];
    expect(ids(orderQueue(q, { ...base, priorityEnabled: false }))).toEqual(['c', 'a', 'b']);
  });

  it('priority on: a booking arriving inside the window goes before an earlier walk-in', () => {
    const q = [walkIn('w', slot - 30 * MIN), booking('b', slot, slot - 10 * MIN)];
    expect(ids(orderQueue(q, { ...base, priorityEnabled: true }))).toEqual(['b', 'w']);
  });

  it('priority on: an early or a late booking counts as a walk-in from its arrival', () => {
    const early = booking('early', slot, slot - 16 * MIN);
    const late = booking('late', slot, slot + 16 * MIN);
    const w = walkIn('w', slot - 5 * MIN);
    expect(ids(orderQueue([late, w, early], { ...base, priorityEnabled: true }))).toEqual(['early', 'w', 'late']);
    // exactly on the edge is still inside the window
    expect(ids(orderQueue([walkIn('w2', slot - 20 * MIN), booking('edge', slot, slot - 15 * MIN)], { ...base, priorityEnabled: true }))).toEqual(['edge', 'w2']);
  });

  it('priority bookings are ordered by slot, then arrival', () => {
    const q = [booking('late-slot', slot + 15 * MIN, slot), booking('first-slot-b', slot, slot + 3 * MIN), booking('first-slot-a', slot, slot + 1 * MIN)];
    expect(ids(orderQueue(q, { ...base, priorityEnabled: true }))).toEqual(['first-slot-a', 'first-slot-b', 'late-slot']);
  });

  it('after 3 priority calls in a row the oldest walk-in is called', () => {
    const q = [
      walkIn('w1', slot - 40 * MIN),
      walkIn('w2', slot - 39 * MIN),
      ...['p1', 'p2', 'p3', 'p4', 'p5'].map((id, i) => booking(id, slot, slot + i)),
    ];
    expect(ids(orderQueue(q, { ...base, priorityEnabled: true }))).toEqual(['p1', 'p2', 'p3', 'w1', 'p4', 'p5', 'w2']);
  });

  it('counts priority calls already made, and called entries never reappear', () => {
    const history = [booking('h1', slot, slot), booking('h2', slot, slot + 1), booking('h3', slot, slot + 2)];
    const q = [walkIn('w', slot - 50 * MIN), booking('p', slot, slot + 3)];
    expect(ids(orderQueue(q, { ...base, priorityEnabled: true, calledHistory: history }))).toEqual(['w', 'p']);
    // a walk-in called last resets the run
    expect(ids(orderQueue(q, { ...base, priorityEnabled: true, calledHistory: [...history, walkIn('hw', slot)] }))).toEqual(['p', 'w']);
  });

  it('with priority on and nobody waiting outside it, the streak changes nothing', () => {
    const q = ['a', 'b', 'c', 'd'].map((id, i) => booking(id, slot, slot + i));
    expect(ids(orderQueue(q, { ...base, priorityEnabled: true }))).toEqual(['a', 'b', 'c', 'd']);
  });
});
