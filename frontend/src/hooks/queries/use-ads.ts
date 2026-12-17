import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  changeAdStatus,
  createAd,
  getAdReport,
  getBanner,
  listAdSlots,
  listAds,
  sendAdEvent,
  updateAd,
  updateAdSlot,
  uploadAdImage,
} from '@/api/ads';
import { queryKeys } from '@/api/query-keys';
import { useLanguage } from '@/hooks/use-language';
import { toastError } from '@/lib/api-errors';
import type { AdEntity, AdLifecycle, AdListFilters, AdReportQuery, BannerSlotCode } from '@/types/ads';

const ERR = 'ads.err';

/**
 * One banner for a slot in the reader's language. Every fetch counts one impression on the server, so it is cached for the visit
 * (staleTime Infinity) and never refetched on focus or remount; a failure shows no banner.
 */
export function useBanner(slot: BannerSlotCode) {
  const { language } = useLanguage();
  return useQuery({
    queryKey: [...queryKeys.ads.banner(slot), language],
    queryFn: () => getBanner(slot, language),
    staleTime: Infinity,
    gcTime: 30 * 60_000,
    retry: false,
  });
}

/** Fire and forget: a featured-card click or a provider phone tap. Never toasts, never blocks the click. */
export const useAdEvent = () => useMutation({ mutationFn: sendAdEvent });

// ---- admin -------------------------------------------------------------------------------------

export const useAdList = <E extends AdEntity>(entity: E, filters: AdListFilters = {}) =>
  useQuery({ queryKey: queryKeys.ads.list(entity, JSON.stringify(filters)), queryFn: () => listAds(entity, filters) });

export function useSaveAd(entity: AdEntity) {
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  return useMutation({
    mutationFn: ({ id, values }: { id?: string; values: Record<string, unknown> }) =>
      id ? updateAd(entity, id, values) : createAd(entity, values),
    onSuccess: () => {
      toast.success(t('ads.saved'));
      return queryClient.invalidateQueries({ queryKey: queryKeys.ads.admin });
    },
    onError: toastError(t, ERR),
  });
}

export function useChangeAdStatus(entity: AdEntity) {
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  return useMutation({
    mutationFn: ({ id, action, reason }: { id: string; action: AdLifecycle; reason?: string }) => changeAdStatus(entity, id, action, reason),
    onSuccess: () => {
      toast.success(t('ads.statusChanged'));
      return queryClient.invalidateQueries({ queryKey: queryKeys.ads.admin });
    },
    onError: toastError(t, ERR),
  });
}

export const useAdSlots = () => useQuery({ queryKey: queryKeys.ads.slots, queryFn: listAdSlots });

export function useUpdateAdSlot() {
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  return useMutation({
    mutationFn: ({ id, ...patch }: { id: string; listPriceKes?: number; isActive?: boolean }) => updateAdSlot(id, patch),
    onSuccess: () => {
      toast.success(t('ads.saved'));
      return queryClient.invalidateQueries({ queryKey: queryKeys.ads.slots });
    },
    onError: toastError(t, ERR),
  });
}

export function useUploadAdImage() {
  const { t } = useLanguage();
  return useMutation({ mutationFn: uploadAdImage, onError: toastError(t, ERR) });
}

export const useAdReport = (query: AdReportQuery | null) =>
  useQuery({
    queryKey: queryKeys.ads.report(JSON.stringify(query)),
    queryFn: () => getAdReport(query!),
    enabled: query !== null,
  });
