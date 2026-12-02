import { Navigate, Outlet } from 'react-router-dom';
import { LoadingState } from '@/components/shared/LoadingState';
import { useSession } from '@/hooks/queries/use-session';

/** Keeps signed-in people off login and register; they land on the home page instead. */
export function GuestRoute() {
  const { user, isPending } = useSession();
  if (isPending) return <LoadingState fullPage />;
  return user ? <Navigate to="/" replace /> : <Outlet />;
}
