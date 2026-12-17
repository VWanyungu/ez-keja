import type { Language } from '@/i18n/messages';

export type UserRole = 'client' | 'landlord' | 'agent' | 'admin';

/** What an admin invite creates; the caretaker is filed under the agent role by the API. */
export type InviteRole = 'landlord' | 'agent' | 'caretaker' | 'admin';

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
