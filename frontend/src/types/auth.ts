import type { Language } from '@/i18n/messages';

export type UserRole = 'client' | 'landlord' | 'agent' | 'admin';

/** Roles a person can pick at registration; admins are invited, never self-registered. */
export type RegisterRole = Exclude<UserRole, 'admin'>;

/** The signed-in account, as `GET /me` returns it (only the fields the UI reads). */
export interface Me {
  id: string;
  email: string;
  displayName: string;
  phone: string | null;
  language: Language;
  roles: UserRole[];
  consent: { currentNoticeVersion: string | null; acceptedAt: string | null };
}
