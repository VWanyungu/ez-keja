import { Navigate, Outlet, useSearchParams } from 'react-router-dom';
import { afterLoginPath } from '@/components/pass/links';
import { LoadingState } from '@/components/shared/LoadingState';
import { useSession } from '@/hooks/queries/use-session';

/** Keeps signed-in people off login and register; they land where `?returnTo=` says (same-site paths only), else on the home page. */
export function GuestRoute() {
  const { user, isPending } = useSession();
  const [params] = useSearchParams();
  if (isPending) return <LoadingState fullPage />;
  return user ? <Navigate to={afterLoginPath(params.get('returnTo'))} replace /> : <Outlet />;
}
