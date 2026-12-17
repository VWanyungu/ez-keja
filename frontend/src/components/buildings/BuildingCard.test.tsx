import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sendAdEvent } from '@/api/ads';
import { wasFeatured } from '@/lib/featured';
import { renderWithProviders } from '@/test/pass-fixtures';
import type { Access } from '@/types/pass';
import type { BuildingCard as Card } from '@/types/search';
import { BuildingCard } from './BuildingCard';

vi.mock('@/api/ads', () => ({ sendAdEvent: vi.fn().mockResolvedValue(undefined) }));

const open: Access = { vacancies: true, contact: true, viewing: true, lockedReason: null };
const needsPass: Access = { vacancies: false, contact: false, viewing: false, lockedReason: 'pass' };
const guest: Access = { ...needsPass, lockedReason: 'login' };

// The shape a free viewer gets: the three vacancy keys are not there at all.
const FREE: Card = {
  id: 'b-1',
  name: 'Mountain View Apartments',
  area: { id: 'a-1', name: 'Matasia' },
  location: { latitude: -1.36, longitude: 36.65 },
  coverPhoto: null,
  rent: { ranges: [{ currencyId: 'kes', currencyCode: 'KES', min: 8000, max: 25000 }] },
  management: { type: 'landlord', name: null, profileUserId: null },
  verification: { account: 'verified', building: 'verified' },
  rating: { average: null, count: 0 },
};
const ENTITLED: Card = { ...FREE, hasVacancy: true, latestUpdate: new Date(Date.now() - 3 * 86_400_000).toISOString(), outdated: false };

describe('BuildingCard lock states', () => {
  beforeEach(() => vi.mocked(sendAdEvent).mockClear());

  it('shows the rent range and no lock for a free viewer whose payload has no access block', () => {
    renderWithProviders(<BuildingCard building={FREE} />);
    expect(screen.getByText('KES 8,000 – 25,000')).toBeInTheDocument();
    expect(screen.queryByText('Needs a pass')).not.toBeInTheDocument();
  });

  it('locks the vacancy line with a static chip when the keys are absent: "needs a pass" for a logged-in free viewer', () => {
    renderWithProviders(<BuildingCard building={FREE} access={needsPass} />);
    expect(screen.getByText('Needs a pass')).toBeInTheDocument();
    expect(screen.queryByText(/Vacant now|Fully let/)).not.toBeInTheDocument();
    expect(screen.getByText('KES 8,000 – 25,000')).toBeInTheDocument();
    // The chip sits inside the card's link, so it must not be a second link.
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('says "log in" instead for a guest', () => {
    renderWithProviders(<BuildingCard building={FREE} access={guest} />);
    expect(screen.getByText('Log in to see')).toBeInTheDocument();
  });

  it('shows vacancy and freshness to a pass holder, with no chip', () => {
    renderWithProviders(<BuildingCard building={ENTITLED} access={open} />);
    expect(screen.getByText('Vacant now')).toBeInTheDocument();
    expect(screen.getByText(/Updated 3 days ago/)).toBeInTheDocument();
    expect(screen.queryByText('Needs a pass')).not.toBeInTheDocument();
  });

  it('shows Fully let (not a lock) when the keys are present and there is no vacancy', () => {
    renderWithProviders(<BuildingCard building={{ ...ENTITLED, hasVacancy: false, latestUpdate: null }} access={open} />);
    expect(screen.getByText('Fully let')).toBeInTheDocument();
  });

  it('shows the rating next to the area', () => {
    renderWithProviders(<BuildingCard building={{ ...FREE, rating: { average: 4.5, count: 12 } }} />);
    expect(screen.getByText('4.5')).toBeInTheDocument();
    expect(screen.getByText('(12)')).toBeInTheDocument();
  });

  it('counts a click on a featured card, and remembers it for the phone tap', async () => {
    renderWithProviders(<BuildingCard building={{ ...FREE, label: 'featured' }} />);
    await userEvent.setup().click(screen.getByRole('link'));
    // The mutation also passes its context as a second argument; only the first is ours.
    expect(vi.mocked(sendAdEvent).mock.calls[0][0]).toEqual({ kind: 'click', type: 'featured_building', id: 'b-1' });
    expect(wasFeatured('b-1')).toBe(true);
  });

  it('sends no ad event for an ordinary card', async () => {
    renderWithProviders(<BuildingCard building={{ ...FREE, id: 'b-2' }} />);
    await userEvent.setup().click(screen.getByRole('link'));
    expect(sendAdEvent).not.toHaveBeenCalled();
    expect(wasFeatured('b-2')).toBe(false);
  });
});
