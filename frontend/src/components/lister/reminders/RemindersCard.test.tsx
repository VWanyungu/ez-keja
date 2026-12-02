import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@/components/i18n/LanguageProvider';
import { RemindersCard } from '@/components/lister/reminders/RemindersCard';
import { shortName } from '@/components/lister/reminders/short-name';
import type { MyBuilding, MyBuildingSpaceType } from '@/types/lister';

const confirmMutate = vi.fn();
const bulkMutate = vi.fn();
let buildings: MyBuilding[] = [];

vi.mock('@/hooks/queries/use-lister', () => ({
  useMyBuildings: () => ({ data: buildings, isPending: false, isError: false, refetch: vi.fn() }),
  useConfirmVacantCount: () => ({ mutate: confirmMutate, isPending: false }),
  useMarkFullyLet: () => ({ mutate: vi.fn(), isPending: false }),
  useBulkConfirm: () => ({ mutate: bulkMutate, isPending: false }),
}));
vi.mock('@/hooks/queries/use-reference', () => ({ useAreas: () => ({ data: [{ id: 'a1', name: 'Ngong' }] }) }));

const spaceType = (overrides: Partial<MyBuildingSpaceType>): MyBuildingSpaceType => ({
  id: 'st-1',
  name: 'Bedsitter · Type C',
  categoryId: 'c1',
  sizeSqm: null,
  rentMode: 'fixed',
  rentAmount: 9500,
  currencyId: 'cur',
  depositAmount: 0,
  vacantCount: 3,
  lastConfirmedAt: '2026-11-25T08:00:00.000000Z',
  daysSinceConfirmed: 8,
  freshness: 'may_be_outdated',
  ...overrides,
});

const renderCard = () =>
  render(
    <MemoryRouter>
      <LanguageProvider>
        <RemindersCard />
      </LanguageProvider>
    </MemoryRouter>,
  );

describe('RemindersCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    buildings = [
      {
        id: 'b1',
        name: 'Mountain View',
        areaId: 'a1',
        coverPhoto: null,
        spaceTypes: [spaceType({}), spaceType({ id: 'st-2', name: 'Fresh one', freshness: 'fresh', daysSinceConfirmed: 1 })],
      } as MyBuilding,
    ];
  });

  it('lists only outdated rows and confirms one at the dialled-in count, then undoes locally', async () => {
    const user = userEvent.setup();
    renderCard();
    expect(screen.getByText('Bedsitter · Type C')).toBeInTheDocument();
    expect(screen.queryByText('Fresh one')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'One fewer vacant' }));
    await user.click(screen.getByRole('button', { name: 'Still 2 vacant' }));
    expect(confirmMutate).toHaveBeenCalledWith({ spaceTypeId: 'st-1', vacantCount: 2 }, expect.anything());
    expect(screen.getByText('Confirmed')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Still 2 vacant' })).toBeInTheDocument();
    expect(confirmMutate).toHaveBeenCalledTimes(1);
  });

  it('bulk confirms every pending row with its last confirmed timestamp unchanged', async () => {
    const user = userEvent.setup();
    renderCard();
    await user.click(screen.getByRole('button', { name: /Confirm all as shown/ }));
    expect(bulkMutate).toHaveBeenCalledWith(
      [{ spaceTypeId: 'st-1', lastConfirmedAt: '2026-11-25T08:00:00.000000Z', vacantCount: 3 }],
      expect.anything(),
    );
  });

  it('shows All caught up when nothing is outdated', () => {
    buildings = [{ ...buildings[0]!, spaceTypes: [spaceType({ freshness: 'fresh' })] }];
    renderCard();
    expect(screen.getByText('All caught up')).toBeInTheDocument();
  });
});

describe('shortName', () => {
  it('keeps the first name and the last initial', () => {
    expect(shortName('Grace Wanjiru')).toBe('Grace W.');
    expect(shortName('Grace')).toBe('Grace');
  });
});
