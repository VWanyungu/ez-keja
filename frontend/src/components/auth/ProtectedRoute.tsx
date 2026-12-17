import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { loginPath } from '@/components/pass/links';
import { LoadingState } from '@/components/shared/LoadingState';
import { useSession } from '@/hooks/queries/use-session';

/** Sends guests to log in, with this page as `returnTo`. The API still checks the session on every call; this only spares them a dead page. */
export function ProtectedRoute() {
  const { user, isPending } = useSession();
  const { pathname, search } = useLocation();
  if (isPending) return <LoadingState fullPage />;
  return user ? <Outlet /> : <Navigate to={loginPath(`${pathname}${search}`)} replace />;
}
