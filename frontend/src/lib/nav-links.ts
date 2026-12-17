import type { MessageKey } from '@/i18n/messages';
import type { MeWithAgentType } from '@/types/visits';

export interface RoleLink {
  label: MessageKey;
  /** A path in the router table (`routes/index.tsx`); keep this list in step with it. */
  to: string;
}

const HUNTER: RoleLink[] = [
  { label: 'nav.pass', to: '/pass' },
  { label: 'viewingQueue.mine.title', to: '/viewings' },
  { label: 'alerts.title', to: '/alerts' },
  { label: 'assistedSearch.title', to: '/assisted-search' },
];

const AGENT: RoleLink[] = [
  { label: 'assistedSearch.agent.title', to: '/agent/assisted-searches' },
  { label: 'earnings.title', to: '/earnings' },
  { label: 'visits.due.title', to: '/agent/visits' },
  { label: 'visits.review.title', to: '/agent/vacancy-reports' },
];

// A caretaker files vacancy reports; the Azkeja agents' pages above check the agent type themselves.
const CARETAKER: RoleLink[] = [
  { label: 'earnings.title', to: '/earnings' },
  { label: 'visits.report.title', to: '/caretaker/vacancy-reports' },
];

const ADMIN: RoleLink[] = [
  { label: 'assistedSearch.admin.title', to: '/admin/assisted-searches' },
  { label: 'earnings.admin.title', to: '/admin/earnings' },
  { label: 'visits.coverage.title', to: '/admin/visits' },
  { label: 'reviews.admin.title', to: '/admin/reviews' },
  { label: 'nav.ads', to: '/admin/ads/campaigns' },
  { label: 'assistedSearch.settings.title', to: '/admin/assisted-search/settings' },
];

/** The release 2 pages a signed-in person can open, by role. Lister pages (videos, viewing sessions) hang off each building instead. */
export function roleLinks(user: Pick<MeWithAgentType, 'roles' | 'agentType'>): RoleLink[] {
  const links: RoleLink[] = [];
  if (user.roles.includes('client')) links.push(...HUNTER);
  if (user.roles.includes('agent')) links.push(...(user.agentType === 'caretaker' ? CARETAKER : AGENT));
  if (user.roles.includes('admin')) links.push(...ADMIN);
  return links.filter((l, i) => links.findIndex((x) => x.to === l.to) === i);
}
