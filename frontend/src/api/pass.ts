import type { Charge, MyPass, PurchaseResult } from '@/types/pass';
import { ApiError, api } from './client';

export const getMyPass = () => api<MyPass>('/me/pass');

/** `msisdn` is E.164 (+2547...). 202 with the pending charge; 409 `PASS_ALREADY_ACTIVE`; 400 `INVALID_MSISDN`. */
export const purchasePass = (msisdn: string) =>
  api<PurchaseResult>('/passes/purchase', { method: 'POST', body: JSON.stringify({ msisdn }) });

export const getCharge = (id: string) => api<Charge>(`/payments/charges/${encodeURIComponent(id)}`);

export const listCharges = () => api<{ items: Charge[] }>('/payments/charges');

/**
 * True for the 403 `PASS_REQUIRED` answer. The client keeps only the body's `data`, which for this error is
 * `{ requirement, loggedIn }`, so that is what identifies it. Mutations can use it to send the user to /pass.
 */
export const isPassRequiredError = (err: unknown): boolean =>
  err instanceof ApiError &&
  err.status === 403 &&
  typeof err.details === 'object' &&
  err.details !== null &&
  'requirement' in err.details;
