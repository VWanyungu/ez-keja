import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { acceptInvite, getInvitePreview, login, logout, register } from '@/api/auth';
import { ApiError } from '@/api/client';
import { queryKeys } from '@/api/query-keys';
import { useLanguage } from '@/hooks/use-language';

function useAuthMutation<TInput>(mutationFn: (input: TInput) => Promise<unknown>) {
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  return useMutation({
    mutationFn,
    // Returning the refetch keeps the form busy until GuestRoute can send the visitor on.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.session }),
    onError: (err) => toast.error(err instanceof ApiError ? err.message : t('error.default')),
  });
}

export const useLogin = () => useAuthMutation(login);
export const useRegister = () => useAuthMutation(register);
export const useAcceptInvite = () => useAuthMutation(acceptInvite);

/** No retries: a dead link (used, revoked, expired) will not come back, and the message should show at once. */
export const useInvitePreview = (token: string) =>
  useQuery({ queryKey: queryKeys.invite(token), queryFn: () => getInvitePreview(token), retry: false });

export function useLogout() {
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  return useMutation({
    mutationFn: logout,
    onSuccess: () => {
      // Nothing cached for this person may reach the next one on the same device.
      queryClient.clear();
      queryClient.setQueryData(queryKeys.session, null);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : t('error.default')),
  });
}
