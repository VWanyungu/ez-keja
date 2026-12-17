import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getMyPass, listCharges } from '@/api/pass';
import { makeCharge, makePass, renderWithProviders } from '@/test/pass-fixtures';
import { MyPassCard } from './MyPassCard';

vi.mock('@/api/pass', () => ({ getMyPass: vi.fn(), listCharges: vi.fn() }));

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

beforeEach(() => {
  vi.mocked(listCharges).mockResolvedValue({ items: [makeCharge({ status: 'succeeded', mpesaReceipt: 'SLK1ABC23' })] });
});

describe('MyPassCard', () => {
  it('shows expiry, days left, Extend and the payment list for an active pass', async () => {
    vi.mocked(getMyPass).mockResolvedValue(makePass({ active: true, current: { startsAt: inDays(-5), expiresAt: inDays(9), source: 'payment' } }));
    renderWithProviders(<MyPassCard />);

    expect(await screen.findByText(/Active until/)).toBeInTheDocument();
    expect(screen.getByText('9 days left')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Extend' })).toHaveAttribute('href', '/pass?returnTo=%2Faccount');
    expect(await screen.findByText('Receipt SLK1ABC23')).toBeInTheDocument();
    expect(screen.getByText('Paid')).toBeInTheDocument();
  });

  it('offers no Extend while the pass has too long left', async () => {
    vi.mocked(getMyPass).mockResolvedValue(makePass({ active: true, canPurchase: false, current: { startsAt: inDays(-1), expiresAt: inDays(30), source: 'admin_grant' } }));
    renderWithProviders(<MyPassCard />);

    expect(await screen.findByText(/Granted by Azkeja/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Extend' })).not.toBeInTheDocument();
  });

  it.each([
    ['none', makePass(), 'You do not have a pass yet.', 'Get a pass'],
    ['expired', makePass({ lastExpiredAt: '2026-11-01T00:00:00Z' }), /Expired on/, 'Buy again'],
    ['pending', makePass({ pendingCharge: { id: 'ch-1', createdAt: new Date().toISOString() }, canPurchase: false }), 'Waiting for your M-Pesa payment', 'Open'],
  ])('shows the %s state with its action', async (_name, pass, text, action) => {
    vi.mocked(getMyPass).mockResolvedValue(pass);
    renderWithProviders(<MyPassCard />);

    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: action })).toBeInTheDocument();
  });

  it('says everything is free when the pass is not required, with no payment list', async () => {
    vi.mocked(getMyPass).mockResolvedValue(makePass({ required: false }));
    renderWithProviders(<MyPassCard />);

    expect(await screen.findByText(/Everything is free right now/)).toBeInTheDocument();
    expect(screen.queryByText('Payments')).not.toBeInTheDocument();
  });
});
