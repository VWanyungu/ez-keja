import { describe, expect, it } from 'vitest';
import routesSource from '@/routes/index.tsx?raw';
import { roleLinks } from './nav-links';
import type { UserRole } from '@/types/auth';

// Every link must land on a registered route (a path in `routes/index.tsx`), so the navigation never has a dead end.
const ROUTES = [...routesSource.matchAll(/path="([^"]+)"/g)].map((m) => m[1]);
const matches = (to: string) =>
  ROUTES.some((route) => new RegExp(`^${route.replace(/:[A-Za-z]+/g, '[^/]+')}$`).test(to));

const links = (roles: UserRole[], agentType?: 'agent' | 'caretaker') => roleLinks({ roles, agentType }).map((l) => l.to);

describe('roleLinks', () => {
  it('gives a hunter the pass, viewings, alerts and assisted search', () => {
    expect(links(['client'])).toEqual(['/pass', '/viewings', '/alerts', '/assisted-search']);
  });

  it('gives an Azkeja agent the queue, earnings and visits, and a caretaker the report page', () => {
    expect(links(['agent'], 'agent')).toEqual(['/agent/assisted-searches', '/earnings', '/agent/visits', '/agent/vacancy-reports']);
    expect(links(['agent'], 'caretaker')).toEqual(['/earnings', '/caretaker/vacancy-reports']);
  });

  it('gives an Admin the admin pages, ads and review moderation', () => {
    expect(links(['admin'])).toEqual(
      expect.arrayContaining(['/admin/assisted-searches', '/admin/earnings', '/admin/visits', '/admin/reviews', '/admin/ads/campaigns']),
    );
  });

  it('gives a landlord nothing here (their pages hang off each building) and never repeats a link', () => {
    expect(links(['landlord'])).toEqual([]);
    const both = links(['client', 'agent', 'admin'], 'agent');
    expect(new Set(both).size).toBe(both.length);
  });

  it('only links to registered routes', () => {
    expect(ROUTES.length).toBeGreaterThan(20);
    const all = [
      ...links(['client', 'agent', 'admin'], 'agent'),
      ...links(['agent'], 'caretaker'),
      // The per-building lister links on the lister dashboard.
      '/lister/buildings/b-1/viewing-sessions',
      '/lister/buildings/b-1/videos',
    ];
    for (const to of all) expect(matches(to), to).toBe(true);
  });
});
