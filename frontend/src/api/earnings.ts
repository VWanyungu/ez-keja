import type { EarningsLedger, EarningsSummaryRow, PayoutInput, Period } from '@/types/earnings';
import { api, ApiError } from './client';
import { asItems } from './assisted-search';

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

const range = (period: Period, extra: Record<string, string | undefined> = {}) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...period, ...extra })) if (value) search.set(key, value);
  const text = search.toString();
  return text ? `?${text}` : '';
};

export const getMyEarnings = (period: Period, cursor?: string) => api<EarningsLedger>(`/me/earnings${range(period, { cursor })}`);

export const getEarningsSummary = (period: Period) =>
  api<EarningsSummaryRow[] | { items: EarningsSummaryRow[] }>(`/admin/earnings/summary${range(period)}`).then(asItems);

export const getPersonLedger = (userId: string, period: Period, cursor?: string) =>
  api<EarningsLedger>(`/admin/earnings/users/${userId}${range(period, { cursor })}`);

export const recordPayout = (input: PayoutInput) => api<unknown>('/admin/earnings/payouts', json('POST', input));

export const voidPayout = (id: string, reason: string) => api<unknown>(`/admin/earnings/payouts/${id}/void`, json('POST', { reason }));

export const reverseEntry = (id: string, reason: string) => api<unknown>(`/admin/earnings/entries/${id}/reverse`, json('POST', { reason }));

export const addAdjustment = (input: { userId: string; amountKes: number; note: string }) =>
  api<unknown>('/admin/earnings/adjustments', json('POST', input));

/** The CSV is not JSON, so it cannot go through `api()`; it still needs the version header and the session cookie. */
export async function downloadSummaryCsv(period: Period): Promise<Blob> {
  const base = import.meta.env.VITE_API_URL ?? 'http://localhost:3012';
  const res = await fetch(`${base}/admin/earnings/report.csv${range(period)}`, { credentials: 'include', headers: { 'api-v': 'v1' } });
  if (!res.ok) throw new ApiError(res.status, res.statusText);
  return res.blob();
}

