import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@/components/i18n/LanguageProvider';
import { SpaceTypeCard } from './SpaceTypeCard';
import type { PublicSpaceType } from '@/types/building';
import type { Access } from '@/types/pass';
import { renderWithProviders } from '@/test/pass-fixtures';

function makeType(overrides: Partial<PublicSpaceType> = {}): PublicSpaceType {
  return {
    id: 'st-1',
    name: 'Bedsitter · Type A',
    category: { id: 'cat-1', code: 'bedsitter', nameEn: 'Bedsitter', nameSw: 'Bedsitter' },
    sizeSqm: 26,
    currency: { id: 'cur-kes', code: 'KES' },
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

describe('SpaceTypeCard lock states', () => {
  // What a viewer without the pass receives: the vacancy keys are missing, the rent is not.
  const { vacantCount, fullyLet, lastConfirmedAt, confirmedDaysAgo, outdated, ...base } = makeType();
  void [vacantCount, fullyLet, lastConfirmedAt, confirmedDaysAgo, outdated];
  const locked = base as PublicSpaceType;
  const show = (access: Access, canCall = false) =>
    renderWithProviders(<SpaceTypeCard spaceType={locked} canCall={canCall} access={access} onCall={vi.fn()} />);

  it('replaces the vacancy count and the freshness with a chip, never a zero, and keeps the rent', () => {
    show({ vacancies: false, contact: false, viewing: false, lockedReason: 'pass' });
    expect(screen.getByText('Needs a pass')).toBeInTheDocument();
    expect(screen.queryByText(/vacant now|Fully let|Updated/i)).not.toBeInTheDocument();
    expect(screen.queryByText('0')).not.toBeInTheDocument();
    expect(screen.getByText('KES 9,500')).toBeInTheDocument();
  });

  it('leads a locked contact to the pass, and a guest to log in first', () => {
    const { unmount } = show({ vacancies: false, contact: false, viewing: false, lockedReason: 'pass' });
    expect(screen.getByRole('link', { name: /Get a pass/ })).toHaveAttribute('href', expect.stringContaining('/pass?'));
    unmount();
    show({ vacancies: false, contact: false, viewing: false, lockedReason: 'login' });
    expect(screen.getByRole('link', { name: /Log in/ })).toHaveAttribute('href', expect.stringContaining('/login?returnTo='));
  });

  it('shows no lock to a pass holder', () => {
    renderWithProviders(<SpaceTypeCard spaceType={makeType()} canCall access={{ vacancies: true, contact: true, viewing: true, lockedReason: null }} onCall={vi.fn()} />);
    expect(screen.getByText('2 vacant now')).toBeInTheDocument();
    expect(screen.queryByText(/Needs a pass|Get a pass/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Call lister' })).toBeInTheDocument();
  });

  it('shows no contact lock on a Fully let type whose contact is hidden for another reason', () => {
    renderWithProviders(
      <SpaceTypeCard spaceType={makeType({ vacantCount: 0, fullyLet: true })} canCall={false} access={{ vacancies: true, contact: true, viewing: true, lockedReason: null }} onCall={vi.fn()} />,
    );
    expect(screen.queryByRole('link', { name: /Get a pass|Log in/ })).not.toBeInTheDocument();
  });
});
