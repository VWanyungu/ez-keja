import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { createAlert, deleteAlert, listAlerts, setAlertActive, unsubscribeAlert } from '@/api/alerts';
import { queryKeys } from '@/api/query-keys';
import { useLanguage } from '@/hooks/use-language';
import { toastError } from '@/lib/api-errors';
import type { AlertInput } from '@/types/alerts';

const ERR = 'alerts.err';

export const useAlerts = () => useQuery({ queryKey: queryKeys.alerts.list, queryFn: listAlerts });

/** Creating an alert needs a pass (403 PASS_REQUIRED), and so does switching one back on; pausing and deleting never do. */
export function useCreateAlert() {
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  return useMutation({
    mutationFn: (input: AlertInput) => createAlert(input),
    onSuccess: () => {
      toast.success(t('alerts.created'));
      return queryClient.invalidateQueries({ queryKey: queryKeys.alerts.all });
    },
    onError: toastError(t, ERR),
  });
}

export function useSetAlertActive() {
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  return useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) => setAlertActive(id, isActive),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.alerts.all }),
    onError: toastError(t, ERR),
  });
}

export function useDeleteAlert() {
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  return useMutation({
    mutationFn: deleteAlert,
    onSuccess: () => {
      toast.success(t('alerts.deleted'));
      return queryClient.invalidateQueries({ queryKey: queryKeys.alerts.all });
    },
    onError: toastError(t, ERR),
  });
}

/** The public unsubscribe page: no session, no toast; the page shows the outcome itself. */
export const useUnsubscribe = () => useMutation({ mutationFn: ({ alertId, token }: { alertId: string; token: string }) => unsubscribeAlert(alertId, token) });
