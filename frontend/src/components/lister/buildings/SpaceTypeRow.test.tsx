import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@/components/i18n/LanguageProvider';
import type { MyBuildingSpaceType } from '@/types/lister';
import { SpaceTypeRow } from './SpaceTypeRow';

const setCount = vi.fn();
const confirm = vi.fn();
vi.mock('@/hooks/queries/use-lister', () => ({
  useSetVacantCount: () => ({ mutate: setCount, isPending: false }),
  useConfirmVacantCount: () => ({ mutate: confirm, isPending: false }),
}));

const makeType = (overrides: Partial<MyBuildingSpaceType> = {}): MyBuildingSpaceType => ({
  id: 'st-1',
  name: 'Bedsitter · Type C',
  categoryId: 'c',
  sizeSqm: 22,
  rentMode: 'fixed',
  rentAmount: 7000,
  currencyId: 'kes',
  depositAmount: 7000,
  vacantCount: 3,
  lastConfirmedAt: '2026-01-01T00:00:00.000000Z',
  daysSinceConfirmed: 5,
  freshness: 'may_be_outdated',
  ...overrides,
});

function renderRow(spaceType: MyBuildingSpaceType, onSelectedChange = vi.fn()) {
  render(
    <MemoryRouter>
      <LanguageProvider>
        <ul>
          <SpaceTypeRow spaceType={spaceType} buildingId="b-1" currencyCode="KES" selected={false} onSelectedChange={onSelectedChange} />
        </ul>
      </LanguageProvider>
    </MemoryRouter>,
  );
  return onSelectedChange;
}

describe('SpaceTypeRow', () => {
  it('shows rent, deposit and size, and confirms an outdated row without sending a count', async () => {
    renderRow(makeType());
    expect(screen.getByText('KES 7,000')).toBeInTheDocument();
    expect(screen.getByText('Deposit KES 7,000')).toBeInTheDocument();
    expect(screen.getByText('22 m²')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Still 3 vacant/ }));
    expect(confirm).toHaveBeenCalledWith({ spaceTypeId: 'st-1' });
    expect(screen.getByRole('link', { name: 'Edit Bedsitter · Type C' })).toHaveAttribute('href', '/lister/buildings/b-1');
  });

  it('moves the number at once and saves the new count', async () => {
    renderRow(makeType({ freshness: 'fresh', daysSinceConfirmed: 0 }));
    expect(screen.queryByRole('button', { name: /Still/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'One more vacant' }));
    expect(screen.getByText('4')).toBeInTheDocument();
    expect(setCount).toHaveBeenCalledWith({ spaceTypeId: 'st-1', vacantCount: 4 }, expect.anything());
  });

  it('shows Fully let instead of a stepper, and cannot be ticked', () => {
    renderRow(makeType({ vacantCount: 0, freshness: 'not_applicable' }));
    expect(screen.getByText('Fully let')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'One more vacant' })).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox')).toBeDisabled();
  });

  it('reports ticking a vacant row', async () => {
    const onSelectedChange = renderRow(makeType());
    await userEvent.click(screen.getByRole('checkbox'));
    expect(onSelectedChange).toHaveBeenCalledWith(true);
  });
});
