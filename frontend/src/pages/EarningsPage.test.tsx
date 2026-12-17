import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import * as api from '@/api/earnings';
import { renderWithProviders } from '@/test/pass-fixtures';
import EarningsPage from './EarningsPage';

vi.mock('@/api/earnings');
// jsdom has no IntersectionObserver, which the scroll reveal needs.
vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });

describe('EarningsPage', () => {
  it('shows the balance, an entry, and a reversal as a negative row', async () => {
    vi.mocked(api.getMyEarnings).mockResolvedValue({
      balance: { earnedKes: 150, reversedKes: 50, paidKes: 0, balanceKes: 100 },
      entries: [
        { id: 'e1', kind: 'weekly_verification', amountKes: 100, createdAt: '2026-12-10T08:00:00Z', note: null, reversalOf: null, buildingName: 'Mwangi Court' },
        { id: 'e2', kind: 'weekly_verification', amountKes: -50, createdAt: '2026-12-11T08:00:00Z', note: null, reversalOf: 'e1', buildingName: 'Mwangi Court' },
      ],
      payouts: [],
      nextCursor: null,
    } as never);
    renderWithProviders(<EarningsPage />);
    expect(await screen.findByTestId('balance')).toHaveTextContent('KES 100');
    expect(screen.getByText('Reversal')).toBeInTheDocument();
    expect(screen.getByText('Weekly visit')).toBeInTheDocument();
  });
});
