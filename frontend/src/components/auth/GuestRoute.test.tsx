import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getSession } from '@/api/auth';
import { LanguageProvider } from '@/components/i18n/LanguageProvider';
import type { Me } from '@/types/auth';
import { GuestRoute } from './GuestRoute';

vi.mock('@/api/auth', () => ({ getSession: vi.fn() }));

const me: Me = {
  id: 'u-1',
  email: 'amina@example.com',
  displayName: 'Amina',
  phone: null,
  language: 'en',
  roles: ['client'],
  consent: { currentNoticeVersion: null, acceptedAt: null },
};

function renderAt(path: string) {
  render(
    <LanguageProvider>
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/" element={<p>Home</p>} />
            <Route element={<GuestRoute />}>
              <Route path="/login" element={<p>Login form</p>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </LanguageProvider>,
  );
}

describe('GuestRoute', () => {
  afterEach(() => vi.resetAllMocks());

  it('shows the page to a guest', async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    renderAt('/login');
    expect(await screen.findByText('Login form')).toBeInTheDocument();
  });

  it('sends a signed-in person home', async () => {
    vi.mocked(getSession).mockResolvedValue(me);
    renderAt('/login');
    expect(await screen.findByText('Home')).toBeInTheDocument();
    expect(screen.queryByText('Login form')).not.toBeInTheDocument();
  });
});
