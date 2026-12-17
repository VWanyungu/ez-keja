import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { toast } from 'sonner';
import { ApiError } from '@/api/client';
import { queryKeys } from '@/api/query-keys';
import { completeVideo, createVideo, listManagedVideos, listVideoTours, putToTicket, removeVideo } from '@/api/videos';
import { useLanguage } from '@/hooks/use-language';
import type { CreateVideoInput, ManagedVideo, VideoTour } from '@/types/videos';

const POLL_MS = 5000;

/**
 * The public tours of a building. `enabled: false` is for a caller that already has them (the public payload).
 * No retries: this feeds an optional section that simply stays hidden when the call fails.
 */
export const useVideoTours = (buildingId: string, enabled = true) =>
  useQuery<VideoTour[]>({
    queryKey: queryKeys.videos.tours(buildingId),
    queryFn: () => listVideoTours(buildingId),
    enabled,
    retry: false,
    staleTime: 60_000,
  });

/** The uploader's list. Polls every 5 s while anything is still uploading or processing. */
export const useManagedVideos = (buildingId: string | undefined) =>
  useQuery<ManagedVideo[]>({
    queryKey: queryKeys.videos.manage(buildingId ?? ''),
    queryFn: () => listManagedVideos(buildingId!),
    enabled: Boolean(buildingId),
    refetchInterval: (query) => (query.state.data?.some((v) => v.status === 'uploading' || v.status === 'processing') ? POLL_MS : false),
  });

/** The API's own message when it has one, else the generic one. */
function useReportError() {
  const { t } = useLanguage();
  return (err: unknown) => toast.error(err instanceof ApiError ? err.message : t('error.default'));
}

export function useRemoveVideo(buildingId: string) {
  const queryClient = useQueryClient();
  const report = useReportError();
  const { t } = useLanguage();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => removeVideo(id, reason),
    onSuccess: () => {
      toast.success(t('videos.manage.removed'));
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.videos.manage(buildingId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.videos.tours(buildingId) }),
      ]);
    },
    onError: report,
  });
}

export type UploadPhase = 'idle' | 'uploading' | 'finalising';

/** What went wrong, so the form can say it in words: the server's answer to the request, or the transfer itself. */
export type UploadFailure = 'budget' | 'type' | 'transfer' | 'other';

export const failureOf = (err: unknown): UploadFailure =>
  err instanceof ApiError ? (err.status === 503 ? 'budget' : err.status === 415 ? 'type' : 'other') : 'transfer';

interface UploadArgs {
  input: CreateVideoInput;
  file: File;
}

/**
 * The whole upload as one mutation: ask for a ticket, send the bytes straight to storage (progress 0 to 1, cancellable),
 * then call "complete". A cancelled or failed transfer removes the row it created so it does not sit as "uploading".
 */
export function useUploadVideo(buildingId: string) {
  const queryClient = useQueryClient();
  const [phase, setPhase] = useState<UploadPhase>('idle');
  const [progress, setProgress] = useState(0);
  const controller = useRef<AbortController | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.videos.manage(buildingId) });

  const mutation = useMutation({
    mutationFn: async ({ input, file }: UploadArgs) => {
      setProgress(0);
      const { video, upload } = await createVideo(buildingId, input);
      const abort = new AbortController();
      controller.current = abort;
      setPhase('uploading');
      try {
        await putToTicket(upload, file, setProgress, abort.signal);
      } catch (err) {
        await removeVideo(video.id, 'Upload did not finish').catch(() => undefined);
        throw err;
      }
      // A failure here leaves the row alone: the server may already hold the bytes, and the list shows its real state.
      setPhase('finalising');
      return completeVideo(video.id);
    },
    onSettled: () => {
      controller.current = null;
      setPhase('idle');
      return refresh();
    },
  });

  const cancel = useCallback(() => controller.current?.abort(), []);
  return { ...mutation, phase, progress, cancel };
}
