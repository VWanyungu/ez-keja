import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import * as api from '@/api/earnings';
import { queryKeys } from '@/api/query-keys';
import type { MessageKey } from '@/i18n/messages';
import { useLanguage } from '@/hooks/use-language';
import { useReportError } from '@/hooks/use-report-error';
import type { Period } from '@/types/earnings';

const keys = queryKeys.earnings;
const periodKey = (p: Period) => `${p.from ?? ''}|${p.to ?? ''}`;

export const useMyEarnings = (period: Period, cursor?: string) =>
  useQuery({ queryKey: [...keys.mineIn(periodKey(period)), cursor ?? ''], queryFn: () => api.getMyEarnings(period, cursor), placeholderData: keepPreviousData });

export const useEarningsSummary = (period: Period) =>
  useQuery({ queryKey: keys.summary(periodKey(period)), queryFn: () => api.getEarningsSummary(period), placeholderData: keepPreviousData });

export const usePersonLedger = (userId: string | undefined, period: Period) =>
  useQuery({ queryKey: keys.person(userId ?? '', periodKey(period)), queryFn: () => api.getPersonLedger(userId!, period), enabled: Boolean(userId) });

/** One write on the ledger changes the person's page and the summary. */
function useLedgerAction<V>(fn: (v: V) => Promise<unknown>, doneKey: MessageKey) {
  const queryClient = useQueryClient();
  const report = useReportError();
  const { t } = useLanguage();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      toast.success(t(doneKey));
      return queryClient.invalidateQueries({ queryKey: keys.all });
    },
    onError: report,
  });
}

export const useRecordPayout = () => useLedgerAction(api.recordPayout, 'earnings.toast.payoutRecorded');
export const useVoidPayout = () => useLedgerAction((v: { id: string; reason: string }) => api.voidPayout(v.id, v.reason), 'earnings.toast.payoutVoided');
export const useReverseEntry = () => useLedgerAction((v: { id: string; reason: string }) => api.reverseEntry(v.id, v.reason), 'earnings.toast.entryReversed');
export const useAddAdjustment = () => useLedgerAction(api.addAdjustment, 'earnings.toast.adjustmentAdded');
