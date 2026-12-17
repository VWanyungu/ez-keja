import type { AlertInput, VacancyAlert } from '@/types/alerts';
import { api } from './client';

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

export const listAlerts = () => api<VacancyAlert[]>('/alerts');

export const createAlert = (input: AlertInput) => api<VacancyAlert>('/alerts', json('POST', input));

export const updateAlert = (id: string, patch: { isActive?: boolean; criteria?: AlertInput }) =>
  api<VacancyAlert>(`/alerts/${id}`, json('PATCH', patch));

export const deleteAlert = (id: string) => api<{ id: string }>(`/alerts/${id}`, json('DELETE'));

/** Public: the e-mail link carries the alert id and its signed token. Idempotent. */
export const unsubscribeAlert = (alertId: string, token: string) =>
  api<{ alertId: string }>('/alerts/unsubscribe', json('POST', { alertId, token }));
