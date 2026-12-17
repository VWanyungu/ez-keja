import type { AlertInput, VacancyAlert } from '@/types/alerts';
import { api } from './client';

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

export const listAlerts = () => api<VacancyAlert[]>('/alerts');

export const createAlert = (input: AlertInput) => api<VacancyAlert>('/alerts', json('POST', input));

/** Pausing never needs a pass; switching an alert back on does (403 PASS_REQUIRED while the pass switch is on). */
export const setAlertActive = (id: string, isActive: boolean) => api<VacancyAlert>(`/alerts/${id}`, json('PATCH', { isActive }));

export const deleteAlert = (id: string) => api<{ id: string }>(`/alerts/${id}`, json('DELETE'));

/** Public: the e-mail link carries the alert id and its signed token. Idempotent. */
export const unsubscribeAlert = (alertId: string, token: string) =>
  api<{ unsubscribed: true }>('/alerts/unsubscribe', json('POST', { alertId, token }));
