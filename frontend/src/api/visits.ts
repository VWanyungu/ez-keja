import type {
  Coverage,
  DueBuilding,
  Page,
  RewardConsentInput,
  SpotCheckSample,
  VacancyReport,
  VacancyReportInput,
  VisitInput,
  VisitPhoto,
  VisitResult,
} from '@/types/visits';
import { api } from './client';
import { qs } from './assisted-search';

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

/** The photo is the raw file as the request body. The server stamps the upload time; nothing about where it was taken is sent. */
export const uploadVisitPhoto = (file: File) =>
  api<VisitPhoto>('/visits/photos', { method: 'POST', body: file, headers: { 'Content-Type': file.type, 'x-file-name': encodeURIComponent(file.name) } });

export const recordVisit = ({ buildingId, ...body }: VisitInput) => api<VisitResult>(`/buildings/${buildingId}/visits`, json('POST', body));

export const listDueVisits = () => api<DueBuilding[]>('/agent/visits/due');

// ---- vacancy reports and reward consent ----------------------------------------------------------

export const listMyReports = (cursor?: string) => api<Page<VacancyReport>>(`/caretaker/vacancy-reports${qs({ cursor, limit: 25 })}`);

export const submitReport = (input: VacancyReportInput) => api<unknown>('/caretaker/vacancy-reports', json('POST', input));

export const listReportsToReview = (cursor?: string) => api<Page<VacancyReport>>(`/agent/vacancy-reports${qs({ status: 'submitted', cursor, limit: 25 })}`);

export const decideReport = (id: string, input: { genuine: boolean; note?: string }) =>
  api<unknown>(`/agent/vacancy-reports/${id}/decide`, json('POST', input));

export const recordRewardConsent = ({ buildingId, ...body }: RewardConsentInput) =>
  api<unknown>(`/agent/buildings/${buildingId}/reward-consent`, json('POST', body));

// ---- admin ---------------------------------------------------------------------------------------

export const getCoverage = () => api<Coverage>('/admin/visits/coverage');

export const getSpotCheckSample = () => api<SpotCheckSample>('/admin/visits/spot-check-sample');

export const rejectVisit = (id: string, reason: string) => api<unknown>(`/admin/visits/${id}/reject`, json('POST', { reason }));

export const spotCheckVisit = (id: string, input: { result: 'ok' | 'failed'; note?: string }) =>
  api<unknown>(`/admin/visits/${id}/spot-check`, json('POST', input));

export const setVisitAgent = (buildingId: string, agentId: string | null) =>
  api<unknown>(`/admin/buildings/${buildingId}/visit-agent`, json('PUT', { agentId }));

export const listAllReports = (cursor?: string) => api<Page<VacancyReport>>(`/admin/vacancy-reports${qs({ cursor, limit: 25 })}`);

export const revokeRewardConsent = (buildingId: string) => api<unknown>(`/admin/buildings/${buildingId}/reward-consent/revoke`, json('POST'));

/** A short-lived link to a restricted file (visit photo, permission proof). Admin only. */
export const getFileLink = (fileId: string) => api<{ url: string; expiresAt: string | null }>(`/files/${fileId}/download`);

