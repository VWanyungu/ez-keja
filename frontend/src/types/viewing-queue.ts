// Contract: Documentation/architecture/release2/03-engagement-advertising.md, sections 3.1 and 4. All times are ISO-8601 strings.

export type SessionStatus = 'open' | 'cancelled';

/** A viewing window a maintainer publishes for a building. */
export interface ViewingSession {
  id: string;
  buildingId: string;
  startsAt: string;
  endsAt: string;
  slotMinutes: number;
  capacityPerSlot: number;
  /** Copied from the building's priority flag when the session was created, so a later change cannot reorder people already waiting. */
  priorityEnabled: boolean;
  status: SessionStatus;
  cancelledAt: string | null;
  createdAt: string;
}

export interface ViewingSlot {
  startsAt: string;
  remaining: number;
}

export type QueueEntryStatus = 'waiting' | 'called' | 'viewed' | 'no_show' | 'cancelled';

/** What a hunter sees of their own place: a position and a count, never other names. */
export interface QueuePosition {
  /** A queue status for a booking in a session; the request's own status (e.g. `accepted`) when it has no queue entry. */
  status: string;
  /** Null when the viewing is not a session booking: then there is no queue and no card. */
  sessionId: string | null;
  slotStart: string | null;
  /** 1 for the next to be called; null once called, viewed or cancelled. */
  position: number | null;
  ahead: number | null;
  /** True when the booking counts as a priority booking (the landlord agreed and it arrived in its slot window). */
  priority: boolean;
}

/** One row of the maintainer's live queue. */
export interface QueueEntry {
  id: string;
  kind: 'booking' | 'walk_in';
  /** The hunter's display name (first word) or the walk-in label; never a phone number or e-mail. */
  name: string;
  viewingId: string | null;
  spaceTypeName: string | null;
  status: QueueEntryStatus;
  class: 'priority' | 'standard';
  position: number | null;
  /** The booked slot's start; null for a walk-in. */
  slotStart: string | null;
  /** Null for a booking that has not arrived yet. */
  arrivedAt: string | null;
  calledAt: string | null;
  finishedAt: string | null;
}

export type ViewingStatus = 'requested' | 'accepted' | 'declined' | 'counter_proposed' | 'cancelled';

/** One row of `GET /viewings?as=client`. `sessionId` is set when the request is a booking in a viewing session. */
export interface ViewingSummary {
  id: string;
  status: ViewingStatus;
  requestedFor: string;
  counterFor: string | null;
  agreedFor: string | null;
  spaceType: { id: string; name: string };
  building: { id: string; name: string };
  cancelReason: string | null;
  createdAt: string;
  sessionId?: string | null;
}

export interface ViewingsPage {
  items: ViewingSummary[];
  nextCursor: string | null;
}

export interface SessionInput {
  startsAt: string;
  endsAt: string;
  slotMinutes?: number;
  capacityPerSlot?: number;
}

/** What the book-a-viewing panel needs to know of each space type of the building. */
export interface BookableSpaceType {
  id: string;
  name: string;
  vacantCount: number;
}

/** `POST /viewing-sessions/:id/bookings`: the booking is a viewing request, already accepted, with the hunter's place in the queue. */
export interface BookingResult {
  viewingId: string;
  sessionId: string;
  status: 'accepted';
  slotStart: string;
  queue: QueuePosition;
}

/** `GET /viewing-sessions/:id/queue` */
export interface SessionQueue {
  session: ViewingSession;
  entries: QueueEntry[];
}
