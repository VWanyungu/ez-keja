import { Navigate, Outlet } from 'react-router-dom';
import { LoadingState } from '@/components/shared/LoadingState';
import { useSession } from '@/hooks/queries/use-session';

/** Sends guests to log in. The API still checks the session on every call; this only spares them a dead page. */
export function ProtectedRoute() {
  const { user, isPending } = useSession();
  if (isPending) return <LoadingState fullPage />;
  return user ? <Outlet /> : <Navigate to="/login" replace />;
}
