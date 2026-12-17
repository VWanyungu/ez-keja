import { Navigate, Outlet } from 'react-router-dom';
import { LoadingState } from '@/components/shared/LoadingState';
import { useSession } from '@/hooks/queries/use-session';

/**
 * For the pages of Azkeja agents and caretakers (both are the `agent` role; Admins may enter too).
 * Pages that are for one agent type only check `agentType` themselves. Nest it inside ProtectedRoute.
 */
export function AgentRoute() {
  const { user, isPending } = useSession();
  if (isPending) return <LoadingState fullPage />;
  return user?.roles.some((role) => role === 'agent' || role === 'admin') ? <Outlet /> : <Navigate to="/account" replace />;
}
