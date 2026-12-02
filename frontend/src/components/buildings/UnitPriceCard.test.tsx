import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@/components/i18n/LanguageProvider';
import { UnitPriceCard } from './UnitPriceCard';
import type { PublicSpaceTypePage } from '@/types/building';

function makeUnit(overrides: Partial<PublicSpaceTypePage> = {}): PublicSpaceTypePage {
  return {
    id: 'st-1',
    name: 'Bedsitter · Type A',
    category: { id: 'cat-1', code: 'bedsitter', nameEn: 'Bedsitter', nameSw: 'Bedsitter' },
    sizeSqm: 26,
    currency: { id: 'cur-kes', code: 'KES' },
    rentOnInterest: false,
    rentAmount: 9500,
    depositAmount: 9500,
    vacantCount: 2,
    fullyLet: false,
    lastConfirmedAt: new Date().toISOString(),
    confirmedDaysAgo: 0,
    outdated: false,
    building: { id: 'b-1', name: 'Mountain View Apartments', area: { id: 'a-1', name: 'Matasia, Ngong' } },
    photos: [],
    management: { type: 'landlord', name: null, profileUserId: null },
    verification: { account: 'verified', building: 'verified' },
    contact: { displayName: 'Jane', phone: null, phoneRequiresLogin: true },
    ...overrides,
  };
}

function renderCard(unit: PublicSpaceTypePage, onCall = vi.fn()) {
  render(
    <MemoryRouter>
      <LanguageProvider>
        <UnitPriceCard unit={unit} copied={false} onCall={onCall} onShare={vi.fn()} />
      </LanguageProvider>
    </MemoryRouter>,
  );
}

describe('UnitPriceCard', () => {
  it('shows the rent without deposit or vacancy, and calls onCall from the call button', async () => {
    const onCall = vi.fn();
    renderCard(makeUnit(), onCall);

    expect(screen.getByRole('heading', { level: 1, name: 'Bedsitter · Type A' })).toBeInTheDocument();
    expect(screen.getByText('KES 9,500')).toBeInTheDocument();
    expect(screen.queryByText(/deposit/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/vacant/i)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /View the building/ })).toHaveAttribute('href', '/buildings/b-1');

    await userEvent.setup().click(screen.getByRole('button', { name: /Call lister/ }));
    expect(onCall).toHaveBeenCalledTimes(1);
  });

  it('hides the call button when Fully let and labels rent on interest', () => {
    renderCard(makeUnit({ fullyLet: true, vacantCount: 0, contact: null, rentOnInterest: true, rentAmount: null }));

    expect(screen.getByText('Rent on interest')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Call lister/ })).not.toBeInTheDocument();
  });
});
