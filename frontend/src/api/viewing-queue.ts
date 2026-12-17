import type {
  BookingResult,
  QueueEntry,
  QueuePosition,
  SessionInput,
  ViewingSession,
  ViewingSlot,
  ViewingSummary,
  ViewingsPage,
} from '@/types/viewing-queue';
import { api } from './client';

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

const DAY_MS = 86_400_000;

// ---- hunter ------------------------------------------------------------------------------------

/**
 * Open sessions of a building from now to 30 days ahead (the booking window). A maintainer also wants the ones that started earlier
 * today, so `pastDays` moves the start back.
 */
export const listBuildingSessions = (buildingId: string, pastDays = 0) => {
  const now = Date.now();
  const query = new URLSearchParams({
    from: new Date(now - pastDays * DAY_MS).toISOString(),
    to: new Date(now + 30 * DAY_MS).toISOString(),
  });
  return api<ViewingSession[]>(`/buildings/${buildingId}/viewing-sessions?${query}`);
};

export const listSessionSlots = (sessionId: string) => api<ViewingSlot[]>(`/viewing-sessions/${sessionId}/slots`);

export const bookSlot = (sessionId: string, input: { spaceTypeId: string; slotStart: string }) =>
  api<BookingResult>(`/viewing-sessions/${sessionId}/bookings`, json('POST', input));

export const getQueuePosition = (viewingId: string) => api<QueuePosition>(`/viewings/${viewingId}/queue-position`);

/** The hunter's own viewing requests and bookings, newest first. */
export const listMyViewings = (cursor?: string) =>
  api<ViewingsPage>(`/viewings?as=client&limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);

export type ViewingAction = 'cancel' | 'accept-counter' | 'decline-counter';

export const actOnViewing = (viewingId: string, action: ViewingAction) =>
  api<ViewingSummary>(`/viewings/${viewingId}/${action}`, json('POST'));

// ---- maintainer --------------------------------------------------------------------------------

export const createSession = (buildingId: string, input: SessionInput) =>
  api<ViewingSession>(`/buildings/${buildingId}/viewing-sessions`, json('POST', input));

export const updateSession = (sessionId: string, patch: { endsAt?: string; capacityPerSlot?: number }) =>
  api<ViewingSession>(`/viewing-sessions/${sessionId}`, json('PATCH', patch));

export const cancelSession = (sessionId: string, reason?: string) =>
  api<ViewingSession>(`/viewing-sessions/${sessionId}/cancel`, json('POST', reason ? { reason } : {}));

/** Whether the landlord agreed to priority for bookings; copied to each session when it is created. */
export const setViewingPriority = (buildingId: string, priorityForBookings: boolean) =>
  api<{ priorityForBookings: boolean }>(`/buildings/${buildingId}/viewing-settings`, json('PUT', { priorityForBookings }));

export const getSessionQueue = async (sessionId: string): Promise<QueueEntry[]> => {
  const result = await api<QueueEntry[] | { entries: QueueEntry[] }>(`/viewing-sessions/${sessionId}/queue`);
  return Array.isArray(result) ? result : result.entries;
};

export const addWalkIn = (sessionId: string, input: { label: string; spaceTypeId?: string }) =>
  api<QueueEntry>(`/viewing-sessions/${sessionId}/walk-ins`, json('POST', input));

export const callNext = (sessionId: string) => api<QueueEntry>(`/viewing-sessions/${sessionId}/call-next`, json('POST'));

export type QueueEntryAction = 'arrive' | 'call' | 'complete' | 'no-show' | 'cancel';

export const actOnQueueEntry = (entryId: string, action: QueueEntryAction) =>
  api<QueueEntry>(`/viewing-queue-entries/${entryId}/${action}`, json('POST'));
