import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import * as api from '@/api/visits';
import { usePagedQuery } from '@/hooks/queries/use-paged';
import { queryKeys } from '@/api/query-keys';
import { useSession } from '@/hooks/queries/use-session';
import type { MessageKey } from '@/i18n/messages';
import { useLanguage } from '@/hooks/use-language';
import { useReportError } from '@/hooks/use-report-error';
import type { MeWithAgentType } from '@/types/visits';

const keys = queryKeys.visits;

/** The signed-in agent's type; `/me` carries it but the shared `Me` type does not declare it. */
export function useAgentType() {
  const { user, isPending } = useSession();
  return { agentType: (user as MeWithAgentType | null)?.agentType ?? null, isPending };
}

export const useDueVisits = () => useQuery({ queryKey: keys.due, queryFn: api.listDueVisits });
export const useMyReports = () => usePagedQuery(keys.myReports, api.listMyReports, (page) => page.items);
export const useReportsToReview = () => usePagedQuery(keys.reports, api.listReportsToReview, (page) => page.items);
export const useCoverage = () => useQuery({ queryKey: keys.coverage, queryFn: api.getCoverage });
export const useSpotCheckSample = () => useQuery({ queryKey: keys.spotChecks, queryFn: api.getSpotCheckSample });
export const useAllReports = () => usePagedQuery(keys.adminReports, api.listAllReports, (page) => page.items);



function useVisitAction<V, R = unknown>(fn: (v: V) => Promise<R>, doneKey?: MessageKey) {
  const queryClient = useQueryClient();
  const report = useReportError();
  const { t } = useLanguage();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      if (doneKey) toast.success(t(doneKey));
      // A visit changes counts too, so the lister and search data is stale as well.
      return Promise.all([queryClient.invalidateQueries({ queryKey: keys.all }), queryClient.invalidateQueries({ queryKey: queryKeys.earnings.all })]);
    },
    onError: report,
  });
}

/** Uploading the photo changes nothing the lists show, so it is a plain mutation. */
export const useUploadVisitPhoto = () => useMutation({ mutationFn: api.uploadVisitPhoto, onError: useReportError() });

export const useRecordVisit = () => useVisitAction(api.recordVisit);
export const useSubmitReport = () => useVisitAction(api.submitReport, 'visits.toast.reportSent');
export const useDecideReport = () => useVisitAction((v: { id: string; genuine: boolean; note?: string }) => api.decideReport(v.id, { genuine: v.genuine, note: v.note }), 'visits.toast.decided');
export const useRecordConsent = () => useVisitAction(api.recordRewardConsent, 'visits.toast.consentRecorded');
export const useRejectVisit = () => useVisitAction((v: { id: string; reason: string }) => api.rejectVisit(v.id, v.reason), 'visits.toast.rejected');
export const useSpotCheck = () => useVisitAction((v: { id: string; result: 'ok' | 'failed'; note?: string }) => api.spotCheckVisit(v.id, { result: v.result, note: v.note }), 'visits.toast.spotChecked');
export const useSetVisitAgent = () => useVisitAction((v: { buildingId: string; agentId: string | null }) => api.setVisitAgent(v.buildingId, v.agentId), 'visits.toast.agentSet');
export const useRevokeConsent = () => useVisitAction(api.revokeRewardConsent, 'visits.toast.consentRevoked');
