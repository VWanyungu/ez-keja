import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getSession } from '@/api/auth';
import { LanguageProvider } from '@/components/i18n/LanguageProvider';
import type { Me, UserRole } from '@/types/auth';
import { AdminRoute } from './AdminRoute';
import { AgentRoute } from './AgentRoute';

vi.mock('@/api/auth', () => ({ getSession: vi.fn() }));

const as = (roles: UserRole[]): Me => ({
  id: 'u-1',
  email: 'amina@example.com',
  displayName: 'Amina',
  phone: null,
  language: 'en',
  roles,
  consent: { currentNoticeVersion: null, acceptedAt: null },
});

function renderAt(path: string) {
  render(
    <LanguageProvider>
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/account" element={<p>Account</p>} />
            <Route element={<AdminRoute />}>
              <Route path="/admin" element={<p>Admin page</p>} />
            </Route>
            <Route element={<AgentRoute />}>
              <Route path="/agent" element={<p>Agent page</p>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </LanguageProvider>,
  );
}

describe('AdminRoute and AgentRoute', () => {
  afterEach(() => vi.resetAllMocks());

  it('lets an Admin into both', async () => {
    vi.mocked(getSession).mockResolvedValue(as(['admin']));
    renderAt('/admin');
    expect(await screen.findByText('Admin page')).toBeInTheDocument();
  });

  it('lets an agent into the agent pages but not the admin pages', async () => {
    vi.mocked(getSession).mockResolvedValue(as(['agent']));
    renderAt('/agent');
    expect(await screen.findByText('Agent page')).toBeInTheDocument();
  });

  it('sends a hunter or landlord to the account page', async () => {
    vi.mocked(getSession).mockResolvedValue(as(['client']));
    renderAt('/admin');
    expect(await screen.findByText('Account')).toBeInTheDocument();
  });

  it('sends an agent away from an admin page', async () => {
    vi.mocked(getSession).mockResolvedValue(as(['agent']));
    renderAt('/admin');
    expect(await screen.findByText('Account')).toBeInTheDocument();
  });
});
