import type {
  Coverage,
  DueBuilding,
  RewardConsentInput,
  SpotCheckVisit,
  VacancyReport,
  VacancyReportInput,
  VisitInput,
  VisitPhoto,
  VisitResult,
} from '@/types/visits';
import { api } from './client';
import { asItems } from './assisted-search';

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

/** The photo is the raw file as the request body. The server stamps the upload time; nothing about where it was taken is sent. */
export const uploadVisitPhoto = (file: File) =>
  api<VisitPhoto>('/visits/photos', { method: 'POST', body: file, headers: { 'Content-Type': file.type } });

export const recordVisit = ({ buildingId, ...body }: VisitInput) => api<VisitResult>(`/buildings/${buildingId}/visits`, json('POST', body));

export const listDueVisits = () => api<DueBuilding[] | { items: DueBuilding[] }>('/agent/visits/due').then(asItems);

// ---- vacancy reports and reward consent ----------------------------------------------------------

export const listMyReports = () => api<VacancyReport[] | { items: VacancyReport[] }>('/caretaker/vacancy-reports').then(asItems);

export const submitReport = (input: VacancyReportInput) => api<VacancyReport>('/caretaker/vacancy-reports', json('POST', input));

export const listReportsToReview = () =>
  api<VacancyReport[] | { items: VacancyReport[] }>('/agent/vacancy-reports?status=submitted').then(asItems);

export const decideReport = (id: string, input: { genuine: boolean; note?: string }) =>
  api<unknown>(`/agent/vacancy-reports/${id}/decide`, json('POST', input));

export const recordRewardConsent = ({ buildingId, ...body }: RewardConsentInput) =>
  api<unknown>(`/agent/buildings/${buildingId}/reward-consent`, json('POST', body));

// ---- admin ---------------------------------------------------------------------------------------

export const getCoverage = () => api<Coverage>('/admin/visits/coverage');

export const getSpotCheckSample = () => api<SpotCheckVisit[] | { items: SpotCheckVisit[] }>('/admin/visits/spot-check-sample').then(asItems);

export const rejectVisit = (id: string, reason: string) => api<unknown>(`/admin/visits/${id}/reject`, json('POST', { reason }));

export const spotCheckVisit = (id: string, input: { result: 'ok' | 'failed'; note?: string }) =>
  api<unknown>(`/admin/visits/${id}/spot-check`, json('POST', input));

export const setVisitAgent = (buildingId: string, agentId: string | null) =>
  api<unknown>(`/admin/buildings/${buildingId}/visit-agent`, json('PUT', { agentId }));

export const listAllReports = () => api<VacancyReport[] | { items: VacancyReport[] }>('/admin/vacancy-reports').then(asItems);

export const revokeRewardConsent = (buildingId: string) => api<unknown>(`/admin/buildings/${buildingId}/reward-consent/revoke`, json('POST'));
