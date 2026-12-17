import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getCharge, getMyPass, purchasePass } from '@/api/pass';
import { makeCharge, makePass, renderWithProviders } from '@/test/pass-fixtures';
import PassPage from './PassPage';

vi.mock('@/api/pass', async (original) => ({
  ...(await original<typeof import('@/api/pass')>()),
  getMyPass: vi.fn(),
  getCharge: vi.fn(),
  purchasePass: vi.fn(),
  listCharges: vi.fn().mockResolvedValue({ items: [] }),
}));
vi.mock('@/hooks/queries/use-session', () => ({ useSession: () => ({ user: { phone: '+254712345678' }, isPending: false }) }));

const ACTIVE = { startsAt: '2026-12-10T00:00:00Z', expiresAt: '2026-12-31T00:00:00Z', source: 'payment' as const };

beforeEach(() => {
  // jsdom has no IntersectionObserver, which Reveal uses.
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
  vi.mocked(getMyPass).mockResolvedValue(makePass());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('PassPage purchase flow', () => {
  it('shows the price, what the pass unlocks and the phone hint, prefilled from the profile', async () => {
    renderWithProviders(<PassPage />);

    expect(await screen.findByRole('button', { name: 'Pay KES 200' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'What the pass unlocks' })).toBeInTheDocument();
    expect(screen.getByLabelText('M-Pesa phone number')).toHaveValue('+254712345678');
    expect(screen.getByText('The M-Pesa number is used to send the payment prompt.')).toBeInTheDocument();
  });

  it('rejects a number that is not Kenyan and sends nothing', async () => {
    renderWithProviders(<PassPage />);
    const input = await screen.findByLabelText('M-Pesa phone number');
    await userEvent.clear(input);
    await userEvent.type(input, '12345');
    await userEvent.click(screen.getByRole('button', { name: 'Pay KES 200' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Enter a Safaricom number');
    expect(purchasePass).not.toHaveBeenCalled();
  });

  it('sends the normalised number, then waits with an announced instruction', async () => {
    vi.mocked(purchasePass).mockResolvedValue({ chargeId: 'ch-1', status: 'pending' });
    vi.mocked(getCharge).mockResolvedValue(makeCharge());
    renderWithProviders(<PassPage />);
    const input = await screen.findByLabelText('M-Pesa phone number');
    await userEvent.clear(input);
    await userEvent.type(input, '0712 345 678');
    await userEvent.click(screen.getByRole('button', { name: 'Pay KES 200' }));

    expect(vi.mocked(purchasePass).mock.calls[0]?.[0]).toBe('+254712345678');
    const status = await screen.findByRole('status', { name: 'Waiting for your M-Pesa payment' });
    expect(status).toHaveTextContent('Check your phone and enter your M-Pesa PIN to pay KES 200.');
  });

  it('polls a pending charge and shows the new expiry and a way back when it succeeds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(getMyPass).mockResolvedValue(makePass({ pendingCharge: { id: 'ch-1', createdAt: new Date().toISOString() } }));
    vi.mocked(getCharge).mockResolvedValueOnce(makeCharge()).mockResolvedValue(makeCharge({ status: 'succeeded', mpesaReceipt: 'SLK1ABC23' }));
    renderWithProviders(<PassPage />, '/pass?returnTo=%2Fbuildings%2Fb-1');
    await screen.findByText(/Check your phone and enter/);

    vi.mocked(getMyPass).mockResolvedValue(makePass({ active: true, canPurchase: false, current: ACTIVE }));
    await act(() => vi.advanceTimersByTimeAsync(3100));

    expect(await screen.findByRole('heading', { name: 'Your pass is active' })).toBeInTheDocument();
    expect(await screen.findByText(/Valid until .*2026/)).toBeInTheDocument();
    expect(screen.getByText('M-Pesa receipt SLK1ABC23')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Continue' })).toHaveAttribute('href', '/buildings/b-1');
  });

  it.each([
    ['cancelled', /You cancelled the payment/],
    ['insufficient_funds', /not enough money/],
    ['wrong_pin', /PIN was not accepted/],
    ['other', /did not go through/],
  ])('explains a %s failure and offers to try again', async (failureCode, message) => {
    vi.mocked(getMyPass).mockResolvedValue(makePass({ pendingCharge: { id: 'ch-1', createdAt: new Date().toISOString() } }));
    vi.mocked(getCharge).mockResolvedValue(makeCharge({ status: 'failed', failureCode }));
    renderWithProviders(<PassPage />);

    expect(await screen.findByText(message)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Pay KES 200' })).toBeInTheDocument();
  });

  it('gives up waiting after 120 seconds and says the pass may still appear', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(getMyPass).mockResolvedValue(makePass({ pendingCharge: { id: 'ch-1', createdAt: new Date(Date.now() - 118_000).toISOString() } }));
    vi.mocked(getCharge).mockResolvedValue(makeCharge());
    renderWithProviders(<PassPage />);
    await screen.findByText(/Check your phone and enter/);

    await act(() => vi.advanceTimersByTimeAsync(3000));

    expect(await screen.findByRole('heading', { name: 'We have not heard from M-Pesa yet' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View my pass' })).toHaveAttribute('href', '/account');
  });
});

describe('PassPage rules', () => {
  it('explains why there is nothing to buy while a pass has too long left', async () => {
    vi.mocked(getMyPass).mockResolvedValue(makePass({ active: true, canPurchase: false, current: ACTIVE }));
    renderWithProviders(<PassPage />);

    expect(await screen.findByRole('heading', { name: 'Your pass is active' })).toBeInTheDocument();
    expect(screen.getByText(/once fewer than 14 days are left/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Pay KES/ })).not.toBeInTheDocument();
  });

  it('says everything is free while the pass is not required', async () => {
    vi.mocked(getMyPass).mockResolvedValue(makePass({ required: false }));
    renderWithProviders(<PassPage />);

    expect(await screen.findByRole('heading', { name: 'Everything is free right now' })).toBeInTheDocument();
    expect(screen.queryByLabelText('M-Pesa phone number')).not.toBeInTheDocument();
  });

  it('tells an active holder who may extend when it will run to', async () => {
    vi.mocked(getMyPass).mockResolvedValue(makePass({ active: true, current: ACTIVE, extendsTo: '2027-01-14T00:00:00Z' }));
    renderWithProviders(<PassPage />);

    expect(await screen.findByText(/extends your pass to .*2027/)).toBeInTheDocument();
  });
});
