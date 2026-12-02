import { useQuery } from '@tanstack/react-query';
import { getSession } from '@/api/auth';
import { queryKeys } from '@/api/query-keys';

/** `user` is null for a guest. `isPending` is true until the first answer, so callers do not flash the guest view. */
export function useSession() {
  const { data, isPending } = useQuery({
    queryKey: queryKeys.session,
    queryFn: getSession,
    // A down API should leave the visitor a guest at once, not after the default retries.
    retry: false,
  });
  return { user: data ?? null, isPending };
}
