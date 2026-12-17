import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { getCharge, getMyPass, listCharges, purchasePass } from '@/api/pass';
import { ApiError } from '@/api/client';
import { queryKeys } from '@/api/query-keys';
import { useLanguage } from '@/hooks/use-language';

/** How often a pending payment is checked, and how long the buyer is asked to wait before the timeout message. */
export const CHARGE_POLL_MS = 3_000;
export const CHARGE_WAIT_SECONDS = 120;

// Pages that carry an `access` block or gated fields; a new pass must not leave them stale.
const GATED_ROOTS = new Set<unknown>(['search', 'buildings', 'space-types']);

function refreshEntitlement(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: queryKeys.pass.all });
  void queryClient.invalidateQueries({ predicate: (q) => GATED_ROOTS.has(q.queryKey[0]) });
}

/** `GET /me/pass`, cached. Guests get a 401, so pass `enabled: false` for them. */
export function usePass({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({ queryKey: queryKeys.pass.me, queryFn: getMyPass, enabled });
}

export function usePassCharges() {
  return useQuery({ queryKey: queryKeys.pass.charges, queryFn: listCharges });
}

/** Polls one charge every few seconds while it is pending; refreshes the pass and gated pages once it succeeds. */
export function useCharge(id: string | null) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: queryKeys.pass.charge(id ?? ''),
    queryFn: () => getCharge(id as string),
    enabled: id !== null,
    refetchInterval: (q) => (q.state.data?.status === 'pending' ? CHARGE_POLL_MS : false),
  });
  const succeeded = query.data?.status === 'succeeded';
  useEffect(() => {
    if (succeeded) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.pass.charges });
      refreshEntitlement(queryClient);
    }
  }, [succeeded, queryClient]);
  return query;
}

export function usePurchasePass() {
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  return useMutation({
    mutationFn: purchasePass,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.pass.me }),
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : t('error.default'));
      // 409: the pass became active (another tab, a late callback). Show the truth.
      if (err instanceof ApiError && err.status === 409) void queryClient.invalidateQueries({ queryKey: queryKeys.pass.me });
    },
  });
}
