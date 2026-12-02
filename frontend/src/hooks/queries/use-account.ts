import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { createDataRequest, listDataRequests, updateProfile } from '@/api/account';
import { ApiError } from '@/api/client';
import { queryKeys } from '@/api/query-keys';
import { useLanguage } from '@/hooks/use-language';

export function useUpdateProfile() {
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  return useMutation({
    mutationFn: updateProfile,
    onSuccess: (me) => {
      // The session is `GET /me`, and PATCH answers with the same shape, so the header updates at once.
      queryClient.setQueryData(queryKeys.session, me);
      toast.success(t('account.saved'));
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : t('error.default')),
  });
}

export function useDataRequests() {
  return useQuery({ queryKey: queryKeys.dataRequests, queryFn: listDataRequests });
}

export function useCreateDataRequest() {
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  return useMutation({
    mutationFn: createDataRequest,
    onSuccess: () => {
      toast.success(t('account.privacy.requested'));
      return queryClient.invalidateQueries({ queryKey: queryKeys.dataRequests });
    },
    // A second open request of the same type is a 409 whose message already says so.
    onError: (err) => toast.error(err instanceof ApiError ? err.message : t('error.default')),
  });
}
