import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  getBuildingReviews,
  getReviewEligibility,
  listAdminReviews,
  moderateReview,
  reportReview,
  saveReview,
  withdrawReview,
  type AdminReviewFilters,
} from '@/api/reviews';
import { queryKeys } from '@/api/query-keys';
import { useLanguage } from '@/hooks/use-language';
import { toastError } from '@/lib/api-errors';
import type { ReportReason, ReviewInput } from '@/types/review';

const ERR = 'reviews.err';

export const useBuildingReviews = (buildingId: string | undefined) =>
  useInfiniteQuery({
    queryKey: queryKeys.reviews.building(buildingId ?? ''),
    queryFn: ({ pageParam }) => getBuildingReviews(buildingId!, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: Boolean(buildingId),
  });

/** Only asked for a signed-in reader; a guest never calls it. */
export const useReviewEligibility = (buildingId: string | undefined, enabled: boolean) =>
  useQuery({
    queryKey: queryKeys.reviews.eligibility(buildingId ?? ''),
    queryFn: () => getReviewEligibility(buildingId!),
    enabled: Boolean(buildingId) && enabled,
    retry: false,
  });

export function useSaveReview(buildingId: string) {
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  return useMutation({
    mutationFn: (input: ReviewInput) => saveReview(buildingId, input),
    onSuccess: () => {
      toast.success(t('reviews.saved'));
      return queryClient.invalidateQueries({ queryKey: queryKeys.reviews.all });
    },
    onError: toastError(t, ERR),
  });
}

export function useWithdrawReview(buildingId: string) {
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  return useMutation({
    mutationFn: () => withdrawReview(buildingId),
    onSuccess: () => {
      toast.success(t('reviews.withdrawn'));
      return queryClient.invalidateQueries({ queryKey: queryKeys.reviews.all });
    },
    onError: toastError(t, ERR),
  });
}

export function useReportReview() {
  const { t } = useLanguage();
  return useMutation({
    mutationFn: ({ reviewId, ...input }: { reviewId: string; reason: ReportReason; comment?: string }) => reportReview(reviewId, input),
    onSuccess: (result) => toast.success(t(result.duplicate ? 'reviews.report.duplicate' : 'reviews.report.sent')),
    onError: toastError(t, ERR),
  });
}

// ---- admin -------------------------------------------------------------------------------------

export const useAdminReviews = (filters: Omit<AdminReviewFilters, 'cursor'>) =>
  useInfiniteQuery({
    queryKey: queryKeys.reviews.adminList(JSON.stringify(filters)),
    queryFn: ({ pageParam }) => listAdminReviews({ ...filters, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

export function useModerateReview() {
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  return useMutation({
    mutationFn: ({ reviewId, action, reason }: { reviewId: string; action: 'hide' | 'restore'; reason: string }) =>
      moderateReview(reviewId, action, reason),
    onSuccess: (_data, { action }) => {
      toast.success(t(action === 'hide' ? 'reviews.admin.hidden' : 'reviews.admin.restored'));
      return queryClient.invalidateQueries({ queryKey: queryKeys.reviews.all });
    },
    onError: toastError(t, ERR),
  });
}
