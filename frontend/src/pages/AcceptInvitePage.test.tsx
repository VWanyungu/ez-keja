import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { acceptInvite, getInvitePreview } from '@/api/auth';
import { ApiError } from '@/api/client';
import { LanguageProvider } from '@/components/i18n/LanguageProvider';
import AcceptInvitePage from './AcceptInvitePage';

vi.mock('@/api/auth', async () => {
  const { ApiError } = await import('@/api/client');
  return { ApiError, getSession: vi.fn(), getInvitePreview: vi.fn(), acceptInvite: vi.fn() };
});

// Radix's checkbox measures itself; jsdom has no ResizeObserver.
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });

function renderPage() {
  render(
    <LanguageProvider>
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={['/accept-invite/tok-123']}>
          <Routes>
            <Route path="/accept-invite/:token" element={<AcceptInvitePage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </LanguageProvider>,
  );
}

afterEach(() => vi.resetAllMocks());

describe('AcceptInvitePage', () => {
  it('shows the invited role and the locked e-mail, and sends the token with the details', async () => {
    vi.mocked(getInvitePreview).mockResolvedValue({
      email: 'grace@example.com',
      displayName: 'Grace Wanjiru',
      role: 'caretaker',
      expiresAt: '2026-12-20T00:00:00Z',
    });
    vi.mocked(acceptInvite).mockResolvedValue({});
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText(/join as a caretaker/)).toBeInTheDocument();
    expect(getInvitePreview).toHaveBeenCalledWith('tok-123');
    expect(screen.getByLabelText('Email')).toHaveValue('grace@example.com');
    expect(screen.getByLabelText('Email')).toHaveAttribute('readonly');
    expect(screen.getByLabelText('Full name')).toHaveValue('Grace Wanjiru');

    await user.click(screen.getByRole('button', { name: 'Activate account' }));
    expect(await screen.findByText('Use at least 8 characters')).toBeInTheDocument();
    expect(acceptInvite).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Password'), 'longenough');
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'Activate account' }));
    await waitFor(() => expect(acceptInvite).toHaveBeenCalled());
    expect(vi.mocked(acceptInvite).mock.calls[0]![0]).toMatchObject({
      token: 'tok-123',
      password: 'longenough',
      displayName: 'Grace Wanjiru',
      phone: null,
      privacyNoticeAccepted: true,
    });
  });

  it('explains a link that cannot be used', async () => {
    vi.mocked(getInvitePreview).mockRejectedValue(new ApiError(409, 'This invite has already been accepted.'));
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('This invite cannot be used');
    expect(screen.queryByRole('button', { name: 'Activate account' })).not.toBeInTheDocument();
  });
});
