import type {
  AcceptAndPayInput,
  AcceptAndPayResult,
  AdminReport,
  AgentCapacity,
  AssistedAgent,
  AssistedSearchDetail,
  AssistedSearchSummary,
  AssistedSearchWork,
  AssistedStatus,
  AssistedTerms,
  CandidateInput,
  Requirements,
} from '@/types/assisted-search';
import { api } from './client';

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

/** Lists arrive either as a bare array or as `{ items }`; the UI does not care which. */
export const asItems = <T>(answer: T[] | { items: T[] } | null | undefined): T[] => (Array.isArray(answer) ? answer : (answer?.items ?? []));

const qs = (params: Record<string, string | boolean | undefined>) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== false) search.set(key, String(value));
  const text = search.toString();
  return text ? `?${text}` : '';
};

// ---- hunter ------------------------------------------------------------------------------------

export const getTerms = () => api<AssistedTerms>('/assisted-searches/terms');

export const listMySearches = () => api<AssistedSearchSummary[] | { items: AssistedSearchSummary[] }>('/assisted-searches').then(asItems);

export const getMySearch = (id: string) => api<AssistedSearchDetail>(`/assisted-searches/${id}`);

export const createSearch = (input: Requirements) => api<AssistedSearchSummary>('/assisted-searches', json('POST', input));

export const updateSearch = (id: string, input: Requirements) => api<AssistedSearchSummary>(`/assisted-searches/${id}`, json('PATCH', input));

export const acceptAndPay = (id: string, input: AcceptAndPayInput) =>
  api<AcceptAndPayResult>(`/assisted-searches/${id}/accept-and-pay`, json('POST', input));

export const cancelMySearch = (id: string, reason: string) => api<unknown>(`/assisted-searches/${id}/cancel`, json('POST', { reason }));

export const disputeSearch = (id: string, reason: string) => api<unknown>(`/assisted-searches/${id}/dispute`, json('POST', { reason }));

export const cancelMyViewing = (searchId: string, viewingId: string) =>
  api<unknown>(`/assisted-searches/${searchId}/viewings/${viewingId}/cancel`, json('POST'));

// ---- agent -------------------------------------------------------------------------------------

export const listAgentSearches = (status?: AssistedStatus) =>
  api<AssistedSearchSummary[] | { items: AssistedSearchSummary[] }>(`/agent/assisted-searches${qs({ status })}`).then(asItems);

export const getAgentSearch = (id: string) => api<AssistedSearchWork>(`/agent/assisted-searches/${id}`);

export const getCapacity = () => api<AgentCapacity>('/agent/assisted-capacity');

const agentPath = (id: string, tail: string) => `/agent/assisted-searches/${id}/${tail}`;

export const startSearch = (id: string) => api<unknown>(agentPath(id, 'start'), json('POST'));

export const addCandidate = (id: string, input: CandidateInput) => api<unknown>(agentPath(id, 'candidates'), json('POST', input));

export const markChecked = (id: string, candidateId: string, note?: string) =>
  api<unknown>(agentPath(id, `candidates/${candidateId}/checked`), json('POST', note ? { note } : {}));

export const shareCandidate = (id: string, candidateId: string) => api<unknown>(agentPath(id, `candidates/${candidateId}/share`), json('POST'));

export const setLandlordPermission = (id: string, candidateId: string, status: 'granted' | 'refused', fileId?: string) =>
  api<unknown>(agentPath(id, `candidates/${candidateId}/landlord-permission`), json('POST', { status, ...(fileId ? { fileId } : {}) }));

export const promoteCandidate = (id: string, candidateId: string, buildingId: string) =>
  api<unknown>(agentPath(id, `candidates/${candidateId}/promote`), json('POST', { buildingId }));

export const scheduleViewing = (id: string, candidateId: string, scheduledFor: string) =>
  api<unknown>(agentPath(id, 'viewings'), json('POST', { candidateId, scheduledFor }));

export const updateViewing = (id: string, viewingId: string, patch: { status?: 'done' | 'no_show' | 'cancelled_by_agent'; scheduledFor?: string }) =>
  api<unknown>(agentPath(id, `viewings/${viewingId}`), json('PATCH', patch));

export const logTime = (id: string, input: { minutes: number; workedOn: string; note?: string }) => api<unknown>(agentPath(id, 'time'), json('POST', input));

export const submitOutcome = (id: string, input: { outcome: 'found' | 'nothing_found'; summary: string }) =>
  api<unknown>(agentPath(id, 'outcome'), json('POST', input));

// ---- admin -------------------------------------------------------------------------------------

export const listAdminSearches = (params: { status?: AssistedStatus; unassigned?: boolean; overdue?: boolean } = {}) =>
  api<AssistedSearchSummary[] | { items: AssistedSearchSummary[] }>(`/admin/assisted-searches${qs(params)}`).then(asItems);

export const getAdminSearch = (id: string) => api<AssistedSearchWork>(`/admin/assisted-searches/${id}`);

export const getAdminReport = () => api<AdminReport>('/admin/assisted-searches/report');

export const assignSearch = (id: string, input: { agentId: string; overrideReason?: string }) =>
  api<unknown>(`/admin/assisted-searches/${id}/assign`, json('POST', input));

export const refundSearch = (id: string, input: { amountKes: number; reason: string }) =>
  api<unknown>(`/admin/assisted-searches/${id}/refund`, json('POST', input));

export const rejectOutcome = (id: string) => api<unknown>(`/admin/assisted-searches/${id}/reject-outcome`, json('POST'));

export const adminCancelSearch = (id: string, input: { reason: string; amountKes?: number }) =>
  api<unknown>(`/admin/assisted-searches/${id}/cancel`, json('POST', input));

export const listAssistedAgents = () => api<AssistedAgent[] | { items: AssistedAgent[] }>('/admin/assisted-agents').then(asItems);

export const saveAssistedAgent = (userId: string, input: { isActive: boolean; maxOpen: number; weeklyMinutesCap: number }) =>
  api<unknown>(`/admin/assisted-agents/${userId}`, json('PUT', input));

export const listTermsVersions = () => api<AssistedTerms[] | { items: AssistedTerms[] }>('/admin/assisted-search-terms').then(asItems);

export type TermsInput = Pick<AssistedTerms, 'version' | 'priceKes' | 'refundKes' | 'maxViewings' | 'windowDays' | 'bodyEn' | 'bodySw'>;

export const publishTerms = (input: TermsInput) => api<AssistedTerms>('/admin/assisted-search-terms', json('POST', input));
