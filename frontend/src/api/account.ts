import type { Language } from '@/i18n/messages';
import type { Me } from '@/types/auth';
import { api } from './client';

export interface ProfilePatch {
  displayName: string;
  phone: string | null;
  language: Language;
}

/** The three requests a person files from their account page (`access` is the Admin-side name for a view). */
export type DataRequestType = 'export' | 'correction' | 'deletion';

export interface DataRequest {
  id: string;
  type: DataRequestType | 'access';
  status: 'open' | 'in_progress' | 'completed' | 'rejected';
}

export const updateProfile = (patch: ProfilePatch) => api<Me>('/me', { method: 'PATCH', body: JSON.stringify(patch) });

export const listDataRequests = () => api<{ items: DataRequest[] }>('/me/data-requests');

export const createDataRequest = (type: DataRequestType) =>
  api<DataRequest>('/me/data-requests', { method: 'POST', body: JSON.stringify({ type }) });
