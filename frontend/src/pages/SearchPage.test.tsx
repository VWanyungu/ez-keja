import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBuildingSearch } from '@/hooks/queries/use-building-search';
import { renderWithProviders } from '@/test/pass-fixtures';
import type { Access } from '@/types/pass';
import type { BuildingCard, SearchPage as Results } from '@/types/search';
import SearchPage from './SearchPage';

vi.mock('@/hooks/queries/use-building-search', () => ({ useBuildingSearch: vi.fn() }));
vi.mock('@/hooks/queries/use-reference', () => ({ useAreas: () => ({ data: [] }), useCategories: () => ({ data: [] }), useCurrencies: () => ({ data: [] }) }));
vi.mock('@/components/search/ResultsMap', () => ({ ResultsMap: () => null }));
vi.mock('@/components/shared/Reveal', () => ({ Reveal: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('@/components/ads/BannerSlot', () => ({ BannerSlot: ({ slot }: { slot: string }) => <aside data-testid={`banner-${slot}`} /> }));

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({ matches: false, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  });
});

const open: Access = { vacancies: true, contact: true, viewing: true, lockedReason: null };
const needsPass: Access = { vacancies: false, contact: false, viewing: false, lockedReason: 'pass' };
const guest: Access = { ...needsPass, lockedReason: 'login' };

const card = (id: string, over: Partial<BuildingCard> = {}): BuildingCard => ({
  id,
  name: `Building ${id}`,
  area: { id: 'a-1', name: 'Matasia' },
  location: { latitude: -1.36, longitude: 36.65 },
  coverPhoto: null,
  rent: { ranges: [{ currencyId: 'kes', currencyCode: 'KES', min: 8000, max: 9000 }] },
  management: { type: 'landlord', name: null, profileUserId: null },
  verification: { account: 'verified', building: 'verified' },
  rating: { average: null, count: 0 },
  ...over,
});

const entitled = (id: string) => card(id, { hasVacancy: true, latestUpdate: null, outdated: false });

function serve(pages: Results[]) {
  vi.mocked(useBuildingSearch).mockReturnValue({
    data: { pages },
    isPending: false,
    isError: false,
    isFetchingNextPage: false,
    hasNextPage: pages[pages.length - 1].nextCursor !== null,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
  } as unknown as ReturnType<typeof useBuildingSearch>);
}

const page = (over: Partial<Results>): Results => ({ items: [], featured: [], nextCursor: null, total: 0, access: open, ...over });

describe('SearchPage', () => {
  beforeEach(() => vi.mocked(useBuildingSearch).mockReset());

  it('renders featured[] as its own labelled strip above the results, apart from the pages', () => {
    serve([page({ items: [entitled('b1'), entitled('b2')], featured: [{ ...entitled('f1'), label: 'featured' }], total: 2 })]);
    renderWithProviders(<SearchPage />);

    const strip = screen.getByRole('region', { name: 'Featured buildings' });
    expect(within(strip).getByText('Featured')).toBeInTheDocument();
    expect(within(strip).getByText('Building f1')).toBeInTheDocument();
    expect(within(strip).queryByText('Building b1')).not.toBeInTheDocument();
    // The strip comes first in the document, and the count is the real results only.
    const all = screen.getAllByText(/^Building /).map((el) => el.textContent?.replace('Verified building', ''));
    expect(all).toEqual(['Building f1', 'Building b1', 'Building b2']);
    expect(screen.getByText('2 results')).toBeInTheDocument();
  });

  it('has no strip when the page carries no featured items', () => {
    serve([page({ items: [entitled('b1')], total: 1 })]);
    renderWithProviders(<SearchPage />);
    expect(screen.queryByRole('region', { name: 'Featured buildings' })).not.toBeInTheDocument();
  });

  it('puts one inline banner after the third card, and none before it', () => {
    serve([page({ items: ['b1', 'b2', 'b3', 'b4'].map(entitled), total: 4 })]);
    renderWithProviders(<SearchPage />);
    const banner = screen.getByTestId('banner-search_inline');
    const cards = screen.getAllByText(/^Building /);
    expect(cards).toHaveLength(4);
    expect(cards[2].compareDocumentPosition(banner) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(cards[3].compareDocumentPosition(banner) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
  });

  it('gives a pass holder the vacancy filter (on by default), freshness on cards and the alerts link', async () => {
    serve([page({ items: [entitled('b1')], total: 1 })]);
    renderWithProviders(<SearchPage />);
    const toggle = screen.getByRole('switch', { name: 'Only buildings with a vacancy' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText('Vacant now')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Get an e-mail when a space opens up' })).toHaveAttribute('href', '/alerts');

    await userEvent.setup().click(toggle);
    expect(vi.mocked(useBuildingSearch).mock.lastCall?.[0]).toMatchObject({ vacantOnly: false });
  });

  it('locks the vacancy filter, freshness and alerts for a free viewer, with a link to the pass', () => {
    serve([page({ items: [card('b1'), card('b2')], total: 2, access: needsPass })]);
    renderWithProviders(<SearchPage />);
    expect(screen.queryByRole('switch', { name: 'Only buildings with a vacancy' })).not.toBeInTheDocument();
    expect(screen.getAllByText('Needs a pass')).toHaveLength(2);
    expect(screen.queryByText(/Vacant now|Fully let/)).not.toBeInTheDocument();
    // Rent over every live type is still there.
    expect(screen.getAllByText('KES 8,000 – 9,000')).toHaveLength(2);
    const toPass = screen.getAllByRole('link', { name: /Current vacancies:\s*Get a pass/ });
    expect(toPass).toHaveLength(2); // the vacancy filter and the alerts entry
    for (const link of toPass) expect(link).toHaveAttribute('href', expect.stringContaining('/pass?returnTo='));
  });

  it('sends a guest to log in from the locked filter', () => {
    serve([page({ items: [card('b1')], total: 1, access: guest })]);
    renderWithProviders(<SearchPage />);
    expect(screen.getByText('Log in to see')).toBeInTheDocument();
    const logins = screen.getAllByRole('link', { name: /Current vacancies:\s*Log in$/ });
    expect(logins).toHaveLength(2); // the vacancy filter and the alerts entry
    for (const link of logins) expect(link).toHaveAttribute('href', expect.stringContaining('/login?returnTo='));
  });

  it('shows nothing locked when the switch is off (access all true) and keeps the assisted-search entry for everyone', () => {
    serve([page({ items: [entitled('b1')], total: 1 })]);
    renderWithProviders(<SearchPage />);
    expect(screen.queryByText(/Needs a pass|Log in to see/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ask an agent to search for you' })).toHaveAttribute('href', '/assisted-search');
  });
});
