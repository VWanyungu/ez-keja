import { Navigate, Outlet } from 'react-router-dom';
import { LoadingState } from '@/components/shared/LoadingState';
import { useSession } from '@/hooks/queries/use-session';

/** Keeps everyone but Admins out of the /admin pages. Nest it inside ProtectedRoute. The API checks the role on every call. */
export function AdminRoute() {
  const { user, isPending } = useSession();
  if (isPending) return <LoadingState fullPage />;
  return user?.roles.includes('admin') ? <Outlet /> : <Navigate to="/account" replace />;
}
