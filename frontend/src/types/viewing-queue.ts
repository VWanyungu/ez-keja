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
}

export interface ViewingSlot {
  startsAt: string;
  remaining: number;
}

export type QueueEntryStatus = 'waiting' | 'called' | 'viewed' | 'no_show' | 'cancelled';

/** What a hunter sees of their own place: a position and a count, never other names. */
export interface QueuePosition {
  status: QueueEntryStatus;
  /** 1 for the next to be called; null once called, viewed or cancelled. */
  position: number | null;
  ahead: number | null;
  /** True when the booking counts as a priority booking (the landlord agreed and it arrived in its slot window). */
  priority: boolean;
}

/** One row of the maintainer's live queue. `label` is the hunter's first name or the walk-in label, never a phone number. */
export interface QueueEntry {
  id: string;
  kind: 'booking' | 'walk_in';
  label: string;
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

/** `POST /viewing-sessions/:id/bookings`: the booking is a viewing request, already accepted. Only its id is relied on. */
export interface BookingResult {
  id: string;
}
