import type { Language } from '@/i18n/messages';
import type { InviteRole, Me } from '@/types/auth';
import { api, ApiError } from './client';

export interface LoginInput {
  email: string;
  password: string;
}

export interface RegisterInput extends LoginInput {
  displayName: string;
  phone: string | null;
  language: Language;
  privacyNoticeAccepted: true;
}

/**
 * The session is the Better Auth cookie the login response sets, so no token is kept in the page.
 * A guest is a normal state here, so a 401 is `null` rather than an error.
 */
export async function getSession(): Promise<Me | null> {
  try {
    return await api<Me>('/me');
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return null;
    throw err;
  }
}

// The answers carry a bearer access token too; nothing here reads it, so they are typed as unknown.
export const login = (input: LoginInput) => api<unknown>('/auth/login', { method: 'POST', body: JSON.stringify(input) });

export const register = (input: RegisterInput) =>
  api<unknown>('/auth/register', { method: 'POST', body: JSON.stringify(input) });

/** What the invite link is for. A bad, used, revoked or expired token is an ApiError whose message says which. */
export interface InvitePreview {
  email: string;
  displayName: string;
  role: InviteRole;
  expiresAt: string;
}

export interface AcceptInviteInput {
  token: string;
  password: string;
  displayName: string;
  phone: string | null;
  language: Language;
  privacyNoticeAccepted: true;
}

export const getInvitePreview = (token: string) => api<InvitePreview>(`/auth/admin-invites/${encodeURIComponent(token)}`);

// Accepting also signs the person in (the answer sets the session cookies), like register.
export const acceptInvite = (input: AcceptInviteInput) =>
  api<unknown>('/auth/admin-invites/accept', { method: 'POST', body: JSON.stringify(input) });

export const logout = () => api<unknown>('/auth/logout', { method: 'POST' });
