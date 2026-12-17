import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '@/api/assisted-search';
import { ApiError } from '@/api/client';
import { renderWithProviders } from '@/test/pass-fixtures';
import type { AssistedTerms } from '@/types/assisted-search';
import { TermsPay } from './TermsPay';

vi.mock('@/api/assisted-search');
// jsdom has no IntersectionObserver, which the scroll reveal needs.
vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
// Radix's checkbox measures itself; jsdom has no ResizeObserver.
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });

const TERMS: AssistedTerms = { id: 't1', version: '1', priceKes: 1500, refundKes: 1000, retainedKes: 500, maxViewings: 3, windowDays: 7, bodyEn: 'Full terms text', bodySw: 'Masharti', effectiveAt: '2026-12-01T00:00:00Z' };

describe('TermsPay', () => {
  beforeEach(() => {
    vi.mocked(api.getTerms).mockResolvedValue(TERMS);
  });

  it('shows price, viewings and refund terms, and keeps Pay off until the terms are accepted', async () => {
    renderWithProviders(<TermsPay searchId="s1" onPaid={() => {}} />);
    expect(await screen.findByText(/Up to 3 viewings within 7 days/)).toBeInTheDocument();
    expect(screen.getByText(/we refund KES 1,000/)).toBeInTheDocument();
    const pay = screen.getByRole('button', { name: /Pay KES 1,500/ });
    expect(pay).toBeDisabled();
    await userEvent.click(screen.getByRole('checkbox'));
    expect(pay).toBeEnabled();
  });

  it('sends the accepted terms id and a number, then reports the prompt', async () => {
    const onPaid = vi.fn();
    vi.mocked(api.acceptAndPay).mockResolvedValue({ status: 'awaiting_payment', chargeId: 'c1', chargeStatus: 'pending' });
    renderWithProviders(<TermsPay searchId="s1" onPaid={onPaid} />);
    await userEvent.click(await screen.findByRole('checkbox'));
    await userEvent.type(screen.getByLabelText(/M-Pesa phone number/), '0712345678');
    await userEvent.click(screen.getByRole('button', { name: /Pay KES 1,500/ }));
    await waitFor(() => expect(onPaid).toHaveBeenCalled());
    expect(api.acceptAndPay).toHaveBeenCalledWith('s1', { termsId: 't1', acceptRefundTerms: true, msisdn: '0712345678' });
  });

  it('says when every agent is busy, and that nothing was charged', async () => {
    vi.mocked(api.acceptAndPay).mockRejectedValue(new ApiError(409, 'busy', undefined, 'ASSISTED_AT_CAPACITY'));
    renderWithProviders(<TermsPay searchId="s1" onPaid={() => {}} />);
    await userEvent.click(await screen.findByRole('checkbox'));
    await userEvent.type(screen.getByLabelText(/M-Pesa phone number/), '0712345678');
    await userEvent.click(screen.getByRole('button', { name: /Pay KES 1,500/ }));
    expect(await screen.findByText(/Nothing was charged/)).toBeInTheDocument();
  });
});
