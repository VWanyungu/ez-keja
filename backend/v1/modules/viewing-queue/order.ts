/**
 * The shared viewing queue (design 03 D2, section 3.1). Order is a pure function of who has arrived and when:
 * nothing is stored, so it can never drift. Times are epoch milliseconds.
 *
 *  1. Priority off: everyone by arrival time (then id).
 *  2. Priority on: a booking that arrives from `graceMs` before its slot to `graceMs` after it is "priority" and
 *     goes first, by (slot, arrival). An early or late booking counts as a walk-in from its arrival time.
 *  3. After `streak` priority calls in a row, the oldest waiting non-priority entry is called.
 *  4. Called entries never move: only waiting ones are ordered.
 */
export interface QueueItem {
  id: string;
  kind: 'booking' | 'walk_in';
  arrivedAt: number;
  /** Slot start, bookings only. */
  slotStart: number | null;
}

export interface OrderOptions {
  priorityEnabled: boolean;
  streak: number;
  graceMs: number;
  /** Entries already called, oldest first: only the trailing run of priority calls matters. */
  calledHistory?: readonly QueueItem[];
}

export const isPriority = (item: QueueItem, priorityEnabled: boolean, graceMs: number): boolean =>
  priorityEnabled && item.kind === 'booking' && item.slotStart !== null && Math.abs(item.arrivedAt - item.slotStart) <= graceMs;

const byArrival = (a: QueueItem, b: QueueItem) => a.arrivedAt - b.arrivedAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const bySlot = (a: QueueItem, b: QueueItem) => (a.slotStart ?? 0) - (b.slotStart ?? 0) || byArrival(a, b);

export function orderQueue(waiting: readonly QueueItem[], opts: OrderOptions): QueueItem[] {
  const priority = waiting.filter((i) => isPriority(i, opts.priorityEnabled, opts.graceMs)).sort(bySlot);
  const rest = waiting.filter((i) => !isPriority(i, opts.priorityEnabled, opts.graceMs)).sort(byArrival);
  let run = 0;
  for (const called of [...(opts.calledHistory ?? [])].reverse()) {
    if (!isPriority(called, opts.priorityEnabled, opts.graceMs)) break;
    run += 1;
  }
  const out: QueueItem[] = [];
  while (priority.length > 0 || rest.length > 0) {
    if (opts.priorityEnabled && run >= opts.streak && rest.length > 0) {
      out.push(rest.shift()!);
      run = 0;
    } else if (priority.length > 0) {
      out.push(priority.shift()!);
      run += 1;
    } else {
      out.push(rest.shift()!);
      run = 0;
    }
  }
  return out;
}
