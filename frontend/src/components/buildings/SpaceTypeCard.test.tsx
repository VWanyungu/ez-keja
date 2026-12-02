import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@/components/i18n/LanguageProvider';
import { SpaceTypeCard } from './SpaceTypeCard';
import type { PublicSpaceType } from '@/types/building';

function makeType(overrides: Partial<PublicSpaceType> = {}): PublicSpaceType {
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
    photo: null,
    ...overrides,
  };
}

describe('SpaceTypeCard', () => {
  it('renders vacancy count and rent without a deposit line, and calls onCall when call button is clicked', async () => {
    const user = userEvent.setup();
    const onCall = vi.fn();
    const spaceType = makeType();

    render(
      <MemoryRouter>
        <LanguageProvider>
          <SpaceTypeCard spaceType={spaceType} canCall onCall={onCall} />
        </LanguageProvider>
      </MemoryRouter>,
    );

    expect(screen.getByText('Bedsitter · Type A')).toBeInTheDocument();
    expect(screen.getByText('2 vacant now')).toBeInTheDocument();
    expect(screen.getByText('KES 9,500')).toBeInTheDocument();
    expect(screen.queryByText(/deposit/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Call lister' }));
    expect(onCall).toHaveBeenCalledWith(spaceType);
  });

  it('hides the call button and labels Fully let when vacantCount is 0', () => {
    render(
      <MemoryRouter>
        <LanguageProvider>
          <SpaceTypeCard
            spaceType={makeType({ vacantCount: 0, fullyLet: true })}
            canCall
            onCall={vi.fn()}
          />
        </LanguageProvider>
      </MemoryRouter>,
    );

    expect(screen.getByText('Fully let')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Call lister' })).not.toBeInTheDocument();
  });
});
