import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  actOnQueueEntry,
  actOnViewing,
  addWalkIn,
  bookSlot,
  callNext,
  cancelSession,
  createSession,
  getQueuePosition,
  getSessionQueue,
  listBuildingSessions,
  listMyViewings,
  listSessionSlots,
  setViewingPriority,
  updateSession,
  type QueueEntryAction,
  type ViewingAction,
} from '@/api/viewing-queue';
import { queryKeys } from '@/api/query-keys';
import { useLanguage } from '@/hooks/use-language';
import { toastError } from '@/lib/api-errors';
import type { SessionInput } from '@/types/viewing-queue';

const ERR = 'viewingQueue.err';

/** Open sessions of the building in the next 30 days. The API answers 403 PASS_REQUIRED when the pass is needed and missing. */
export const useBuildingSessions = (buildingId: string | undefined) =>
  useQuery({
    queryKey: queryKeys.viewingQueue.sessions(buildingId ?? ''),
    queryFn: () => listBuildingSessions(buildingId!),
    enabled: Boolean(buildingId),
    retry: false,
  });

export const useSessionSlots = (sessionId: string | undefined) =>
  useQuery({
    queryKey: queryKeys.viewingQueue.slots(sessionId ?? ''),
    queryFn: () => listSessionSlots(sessionId!),
    enabled: Boolean(sessionId),
    retry: false,
    // A slot can fill while the hunter is choosing.
    refetchInterval: 30_000,
  });

export function useBookSlot() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ sessionId, ...input }: { sessionId: string; spaceTypeId: string; slotStart: string }) => bookSlot(sessionId, input),
    // The panel shows the outcome (confirmation or the reason) inline, so there is no toast here.
    // On success the lists change; on SLOT_FULL the slot picker must show the slot as full now.
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.viewingQueue.all }),
  });
}

export const useQueuePosition = (viewingId: string | undefined, enabled = true) =>
  useQuery({
    queryKey: queryKeys.viewingQueue.position(viewingId ?? ''),
    queryFn: () => getQueuePosition(viewingId!),
    enabled: Boolean(viewingId) && enabled,
    // A viewing that is not in a queue answers 404; the card then simply does not show.
    retry: false,
    refetchInterval: 20_000,
  });

export const useMyViewings = () =>
  useInfiniteQuery({
    queryKey: queryKeys.viewingQueue.mine,
    queryFn: ({ pageParam }) => listMyViewings(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });

export function useViewingAction() {
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  return useMutation({
    mutationFn: ({ viewingId, action }: { viewingId: string; action: ViewingAction }) => actOnViewing(viewingId, action),
    onSuccess: (_data, { action }) => toast.success(t(`viewingQueue.mine.done.${action}` as const)),
    onError: toastError(t, ERR),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.viewingQueue.all }),
  });
}

// ---- maintainer --------------------------------------------------------------------------------

/** Sessions of a building as its maintainer sees them, including the ones that started earlier today. */
export const useManagedSessions = (buildingId: string | undefined) =>
  useQuery({
    queryKey: queryKeys.viewingQueue.managedSessions(buildingId ?? ''),
    queryFn: () => listBuildingSessions(buildingId!, 1),
    enabled: Boolean(buildingId),
  });

export function useCreateSession(buildingId: string) {
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  return useMutation({
    mutationFn: (input: SessionInput) => createSession(buildingId, input),
    onSuccess: () => {
      toast.success(t('viewingQueue.sessions.created'));
      return queryClient.invalidateQueries({ queryKey: queryKeys.viewingQueue.all });
    },
    onError: toastError(t, ERR),
  });
}

export function useUpdateSession() {
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  return useMutation({
    mutationFn: ({ sessionId, ...patch }: { sessionId: string; endsAt?: string; capacityPerSlot?: number }) => updateSession(sessionId, patch),
    onSuccess: () => {
      toast.success(t('viewingQueue.sessions.updated'));
      return queryClient.invalidateQueries({ queryKey: queryKeys.viewingQueue.all });
    },
    onError: toastError(t, ERR),
  });
}

export function useCancelSession() {
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  return useMutation({
    mutationFn: ({ sessionId, reason }: { sessionId: string; reason?: string }) => cancelSession(sessionId, reason),
    onSuccess: () => {
      toast.success(t('viewingQueue.sessions.cancelled'));
      return queryClient.invalidateQueries({ queryKey: queryKeys.viewingQueue.all });
    },
    onError: toastError(t, ERR),
  });
}

/** The priority flag lives on the building, so the lister cache (the editor's building detail) goes stale too. */
export function useSetViewingPriority(buildingId: string) {
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  return useMutation({
    mutationFn: (priorityForBookings: boolean) => setViewingPriority(buildingId, priorityForBookings),
    onSuccess: () => {
      toast.success(t('viewingQueue.priority.saved'));
      return queryClient.invalidateQueries({ queryKey: ['lister'] });
    },
    onError: toastError(t, ERR),
  });
}

/** The live queue refreshes by itself every 15 seconds, so a busy afternoon needs no reloads. */
export const useSessionQueue = (sessionId: string | undefined) =>
  useQuery({
    queryKey: queryKeys.viewingQueue.queue(sessionId ?? ''),
    queryFn: () => getSessionQueue(sessionId!),
    enabled: Boolean(sessionId),
    refetchInterval: 15_000,
  });

export function useQueueActions(sessionId: string) {
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.viewingQueue.queue(sessionId) });
  return {
    walkIn: useMutation({
      mutationFn: (input: { label: string; spaceTypeId?: string }) => addWalkIn(sessionId, input),
      onSuccess: refresh,
      onError: toastError(t, ERR),
    }),
    callNext: useMutation({ mutationFn: () => callNext(sessionId), onSuccess: refresh, onError: toastError(t, ERR) }),
    entry: useMutation({
      mutationFn: ({ entryId, action }: { entryId: string; action: QueueEntryAction }) => actOnQueueEntry(entryId, action),
      onSuccess: refresh,
      onError: toastError(t, ERR),
    }),
  };
}

