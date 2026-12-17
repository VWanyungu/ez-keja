import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getSession } from '@/api/auth';
import { LanguageProvider } from '@/components/i18n/LanguageProvider';
import type { Me } from '@/types/auth';
import { GuestRoute } from './GuestRoute';
import { ProtectedRoute } from './ProtectedRoute';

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

function Where() {
  const { pathname, search } = useLocation();
  return <p>{`at ${pathname}${search}`}</p>;
}

function renderAt(path: string) {
  render(
    <LanguageProvider>
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route element={<GuestRoute />}>
              <Route path="/login" element={<Where />} />
            </Route>
            <Route element={<ProtectedRoute />}>
              <Route path="/pass" element={<Where />} />
            </Route>
            <Route path="*" element={<Where />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </LanguageProvider>,
  );
}

describe('returnTo', () => {
  afterEach(() => vi.resetAllMocks());

  it('sends a guest from a protected page to login and carries the page along', async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    renderAt('/pass?feature=contact');
    expect(await screen.findByText('at /login?returnTo=%2Fpass%3Ffeature%3Dcontact')).toBeInTheDocument();
  });

  it('keeps the whole path and query in returnTo', async () => {
    vi.mocked(getSession).mockResolvedValue(me);
    renderAt('/login?returnTo=%2Fpass%3FreturnTo%3D%252Fbuildings%252F1%26feature%3Dcontact');
    expect(await screen.findByText('at /pass?returnTo=%2Fbuildings%2F1&feature=contact')).toBeInTheDocument();
  });

  it.each([
    ['https://evil.example', 'at /'],
    ['//evil.example', 'at /'],
    ['/\\evil.example', 'at /'],
    ['/login', 'at /'],
  ])('a signed-in visitor with returnTo=%s lands on the home page', async (returnTo, landing) => {
    vi.mocked(getSession).mockResolvedValue(me);
    renderAt(`/login?${new URLSearchParams({ returnTo })}`);
    expect(await screen.findByText(landing)).toBeInTheDocument();
  });
});
