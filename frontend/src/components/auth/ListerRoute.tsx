import { Navigate, Outlet } from 'react-router-dom';
import { LoadingState } from '@/components/shared/LoadingState';
import { useSession } from '@/hooks/queries/use-session';
import { LISTER_ROLES } from '@/lib/lister';

/**
 * Keeps renters out of the lister pages. Nest it inside ProtectedRoute, so a guest is sent to log in
 * first. The API refuses these calls for a non-lister anyway; this only spares them a page of errors.
 */
export function ListerRoute() {
  const { user, isPending } = useSession();
  if (isPending) return <LoadingState fullPage />;
  return user?.roles.some((role) => (LISTER_ROLES as readonly string[]).includes(role)) ? <Outlet /> : <Navigate to="/account" replace />;
}
