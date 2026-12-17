import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import * as api from '@/api/assisted-search';
import { uploadEvidence } from '@/api/lister';
import { queryKeys } from '@/api/query-keys';
import { useReportError } from '@/hooks/use-report-error';
import type { MessageKey } from '@/i18n/messages';
import { useLanguage } from '@/hooks/use-language';
import { ApiError } from '@/api/client';
import { usePagedQuery } from '@/hooks/queries/use-paged';
import type { AdminSearchFilter } from '@/api/assisted-search';
import type { AssistedSearchDetail, AssistedStatus } from '@/types/assisted-search';

const keys = queryKeys.assistedSearch;

/** A 404 `FEATURE_DISABLED` means the switch is off: the pages show "not available" instead of an error. */
export const isFeatureOff = (err: unknown) => err instanceof ApiError && err.code === 'FEATURE_DISABLED';

/** Poll while the M-Pesa prompt is open; stop once the charge has an answer. */
export const PAYMENT_POLL_MS = 3000;
export const isWaitingForPayment = (search?: Pick<AssistedSearchDetail, 'status' | 'chargeStatus'>) =>
  search?.status === 'awaiting_payment' && search.chargeStatus === 'pending';

// ---- hunter ------------------------------------------------------------------------------------

export const useTerms = () => useQuery({ queryKey: keys.terms, queryFn: api.getTerms, retry: false });

export const useMySearches = () => useQuery({ queryKey: keys.list, queryFn: api.listMySearches, retry: false });

export const useMySearch = (id: string | undefined) =>
  useQuery({
    queryKey: keys.detail(id ?? ''),
    queryFn: () => api.getMySearch(id!),
    enabled: Boolean(id),
    retry: false,
    refetchInterval: (query) => (isWaitingForPayment(query.state.data) ? PAYMENT_POLL_MS : false),
  });

/** Every hunter write can change the list and the detail, and may change the agent's queue. */
function useRefreshAll() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: keys.all });
}

export function useSaveRequirements(existingId?: string) {
  const refresh = useRefreshAll();
  const report = useReportError();
  return useMutation({
    mutationFn: (input: Parameters<typeof api.createSearch>[0]) => (existingId ? api.updateSearch(existingId, input) : api.createSearch(input)),
    onSuccess: refresh,
    onError: report,
  });
}

export function useAcceptAndPay(id: string) {
  const refresh = useRefreshAll();
  const report = useReportError();
  return useMutation({
    mutationFn: (input: Parameters<typeof api.acceptAndPay>[1]) => api.acceptAndPay(id, input),
    onSuccess: refresh,
    onError: report,
  });
}

function useSearchAction<V>(fn: (v: V) => Promise<unknown>, doneKey?: MessageKey) {
  const refresh = useRefreshAll();
  const report = useReportError();
  const { t } = useLanguage();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      if (doneKey) toast.success(t(doneKey));
      return refresh();
    },
    onError: report,
  });
}

export const useCancelMySearch = (id: string) => useSearchAction((reason: string) => api.cancelMySearch(id, reason), 'assistedSearch.toast.cancelled');
export const useDisputeSearch = (id: string) => useSearchAction((reason: string) => api.disputeSearch(id, reason), 'assistedSearch.toast.disputed');
export const useCancelMyViewing = (id: string) => useSearchAction((viewingId: string) => api.cancelMyViewing(id, viewingId));

// ---- agent -------------------------------------------------------------------------------------

export const useCapacity = () => useQuery({ queryKey: keys.capacity, queryFn: api.getCapacity, retry: false });

export const useAgentSearches = (status?: AssistedStatus) =>
  usePagedQuery(keys.agentList(status ?? 'all'), (cursor) => api.listAgentSearches(status, cursor), (page) => page.items);

export const useAgentSearch = (id: string | undefined) =>
  useQuery({ queryKey: keys.agentDetail(id ?? ''), queryFn: () => api.getAgentSearch(id!), enabled: Boolean(id), retry: false });

export const useStartSearch = (id: string) => useSearchAction(() => api.startSearch(id));
export const useAddCandidate = (id: string) => useSearchAction((input: Parameters<typeof api.addCandidate>[1]) => api.addCandidate(id, input), 'assistedSearch.toast.candidateAdded');
export const useMarkChecked = (id: string) => useSearchAction((candidateId: string) => api.markChecked(id, candidateId));
export const useShareCandidate = (id: string) => useSearchAction((candidateId: string) => api.shareCandidate(id, candidateId), 'assistedSearch.toast.shared');
export const useSetPermission = (id: string) =>
  useSearchAction((v: { candidateId: string; status: 'granted' | 'refused' | 'not_asked'; fileId?: string }) => api.setLandlordPermission(id, v.candidateId, v.status, v.fileId));
export const usePromoteCandidate = (id: string) =>
  useSearchAction((v: { candidateId: string; buildingId: string }) => api.promoteCandidate(id, v.candidateId, v.buildingId), 'assistedSearch.toast.promoted');
export const useScheduleViewing = (id: string) =>
  useSearchAction((v: { candidateId: string; scheduledFor: string }) => api.scheduleViewing(id, v.candidateId, v.scheduledFor), 'assistedSearch.toast.viewingScheduled');
export const useUpdateViewing = (id: string) =>
  useSearchAction((v: { viewingId: string; patch: Parameters<typeof api.updateViewing>[2] }) => api.updateViewing(id, v.viewingId, v.patch));
export const useLogTime = (id: string) => useSearchAction((input: Parameters<typeof api.logTime>[1]) => api.logTime(id, input), 'assistedSearch.toast.timeLogged');
export const useSubmitOutcome = (id: string) => useSearchAction((input: Parameters<typeof api.submitOutcome>[1]) => api.submitOutcome(id, input), 'assistedSearch.toast.outcomeSent');

// ---- admin -------------------------------------------------------------------------------------

export const useAdminSearches = (filter: AdminSearchFilter = {}) =>
  usePagedQuery([...keys.adminList, filter], (cursor) => api.listAdminSearches(filter, cursor), (page) => page.items);
export const useOrphanPayments = () => useQuery({ queryKey: [...keys.admin, 'orphans'], queryFn: api.listOrphanPayments, retry: false });
export const useAgentAccounts = () => useQuery({ queryKey: [...keys.agents, 'accounts'], queryFn: api.listAgentAccounts, retry: false });
export const useAdminSearch = (id: string | undefined) =>
  useQuery({ queryKey: keys.adminDetail(id ?? ''), queryFn: () => api.getAdminSearch(id!), enabled: Boolean(id), retry: false });
export const useAdminReport = () => useQuery({ queryKey: keys.adminReport, queryFn: api.getAdminReport, retry: false });
export const useAssistedAgents = () => useQuery({ queryKey: keys.agents, queryFn: api.listAssistedAgents, retry: false });
export const useTermsVersions = () => useQuery({ queryKey: keys.termsVersions, queryFn: api.listTermsVersions, retry: false });

export const useAssign = (id: string) => useSearchAction((input: Parameters<typeof api.assignSearch>[1]) => api.assignSearch(id, input), 'assistedSearch.toast.assigned');
export const useRefund = (id: string) => useSearchAction((input: Parameters<typeof api.refundSearch>[1]) => api.refundSearch(id, input), 'assistedSearch.toast.refunded');
export const useRejectOutcome = (id: string) => useSearchAction((reason?: string) => api.rejectOutcome(id, reason), 'assistedSearch.toast.outcomeRejected');
export const useAdminCancel = (id: string) => useSearchAction((input: Parameters<typeof api.adminCancelSearch>[1]) => api.adminCancelSearch(id, input), 'assistedSearch.toast.cancelled');

export const useSaveAgent = () =>
  useSearchAction((v: { userId: string; isActive: boolean; maxOpen?: number; weeklyMinutesCap?: number }) => {
    const { userId, ...input } = v;
    return api.saveAssistedAgent(userId, input);
  }, 'assistedSearch.toast.saved');
export const usePublishTerms = () => useSearchAction((input: api.TermsInput) => api.publishTerms(input), 'assistedSearch.toast.termsPublished');

/** The landlord's written permission is uploaded as restricted evidence first; the permission call then names the file. */
export const useUploadPermissionFile = () => useMutation({ mutationFn: uploadEvidence, onError: useReportError() });
