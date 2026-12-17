import { describe, expect, it, vi, beforeEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LanguageProvider } from '@/components/i18n/LanguageProvider';
import { selectPromotedProviders } from '@/lib/building-summary';
import { NearbyServicesSection } from './NearbyServicesSection';
import type { PublicServiceProvider } from '@/types/building';

const mockUseNearbyServices = vi.fn();

vi.mock('@/hooks/queries/use-building-detail', () => ({
  useNearbyServices: (areaId: string | undefined) => mockUseNearbyServices(areaId),
}));

const PROVIDERS: PublicServiceProvider[] = [
  {
    id: 'p1',
    name: 'FastNet Wifi',
    contactName: 'Joseph Kamau',
    description: 'Fibre setup',
    email: 'info@fastnet.co.ke',
    phone: '+254722410880',
    websiteUrl: 'https://fastnet.co.ke',
    logo: {
      thumb: 'https://cdn.example.com/320/fastnet.png',
      medium: 'https://cdn.example.com/800/fastnet.png',
      full: 'https://cdn.example.com/fastnet.png',
    },
    languages: ['en', 'sw'],
    category: { id: 'c-wifi', code: 'wifi', nameEn: 'Wi-Fi', nameSw: 'Wi-Fi' },
    featured: false,
    label: null,
  },
  {
    id: 'p2',
    name: 'Ngong Fibre Co.',
    contactName: 'Brian Kiprop',
    description: '24hr installation',
    email: 'support@ngongfibre.co.ke',
    phone: '+254715308711',
    websiteUrl: null,
    logo: null,
    languages: ['en'],
    category: { id: 'c-wifi', code: 'wifi', nameEn: 'Wi-Fi', nameSw: 'Wi-Fi' },
    featured: false,
    label: null,
  },
  {
    id: 'p3',
    name: 'AquaRefill',
    contactName: 'Mary Achieng',
    description: '20L water delivery',
    email: 'hello@aquarefill.co.ke',
    phone: '+254733218507',
    websiteUrl: 'https://aquarefill.co.ke',
    logo: null,
    languages: ['en', 'sw'],
    category: { id: 'c-water', code: 'water_refill', nameEn: 'Water refill', nameSw: 'Kujaza maji' },
    featured: false,
    label: null,
  },
  {
    id: 'p4',
    name: 'GasLink',
    contactName: 'Peter Mwangi',
    description: 'Cylinder swap',
    email: 'orders@gaslink.co.ke',
    phone: '+254711902346',
    websiteUrl: null,
    logo: null,
    languages: ['en', 'sw'],
    category: { id: 'c-gas', code: 'gas_refill', nameEn: 'Gas refill', nameSw: 'Kujaza gesi' },
    featured: false,
    label: null,
  },
];

describe('selectPromotedProviders', () => {
  it('picks up to 3 providers preferring distinct categories first', () => {
    const promoted = selectPromotedProviders(PROVIDERS);
    expect(promoted.map((p) => p.name)).toEqual(['FastNet Wifi', 'AquaRefill', 'GasLink']);
  });
});

describe('NearbyServicesSection', () => {
  beforeEach(() => {
    // jsdom lacks these; Radix Select calls them when the list opens.
    Element.prototype.hasPointerCapture ??= () => false;
    Element.prototype.releasePointerCapture ??= () => {};
    Element.prototype.scrollIntoView ??= () => {};
    mockUseNearbyServices.mockReturnValue({
      isPending: false,
      isError: false,
      data: {
        items: PROVIDERS,
        categories: [
          { id: 'c-wifi', code: 'wifi', nameEn: 'Wi-Fi', nameSw: 'Wi-Fi', count: 2 },
          { id: 'c-water', code: 'water_refill', nameEn: 'Water refill', nameSw: 'Kujaza maji', count: 1 },
          { id: 'c-gas', code: 'gas_refill', nameEn: 'Gas refill', nameSw: 'Kujaza gesi', count: 1 },
        ],
      },
    });
  });

  it('renders contact name, email, phone, optional website link, and filters by category dropdown', async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <LanguageProvider>
          <NearbyServicesSection areaId="area-1" />
        </LanguageProvider>
      </QueryClientProvider>,
    );

    expect(screen.getByRole('heading', { name: 'Nearby services' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Promoted' })).toBeInTheDocument();

    const filter = screen.getByRole('combobox', { name: 'Filter by category' });
    expect(filter).toHaveTextContent('All 4');

    expect(screen.getAllByText('Ngong Fibre Co.')).toHaveLength(1);
    // The minimal card drops the contact person, category and email; it shows the name, phone and a plain website link.
    expect(screen.queryByText('Mary Achieng')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Email hello@aquarefill.co.ke' })).not.toBeInTheDocument();
    expect(screen.getAllByText('FastNet Wifi')).toHaveLength(2);
    expect(screen.getAllByRole('link', { name: 'Call +254733218507' })).toHaveLength(2);
    expect(screen.queryByText('20L water delivery')).not.toBeInTheDocument();
    expect(screen.queryByText('EN · SW')).not.toBeInTheDocument();
    expect(screen.queryByText('EN')).not.toBeInTheDocument();

    // Website pill renders for providers with websiteUrl and is omitted when null.
    const aquaWebsiteLinks = screen.getAllByRole('link', { name: 'Visit AquaRefill website' });
    expect(aquaWebsiteLinks).toHaveLength(2);
    expect(aquaWebsiteLinks[0]).toHaveAttribute('href', 'https://aquarefill.co.ke');
    expect(aquaWebsiteLinks[0]).toHaveAttribute('target', '_blank');
    expect(screen.queryByRole('link', { name: 'Visit GasLink website' })).not.toBeInTheDocument();

    // Logo renders without a background/border box when present; providers without a logo omit it.
    const fastNetLogos = screen.getAllByAltText('FastNet Wifi logo');
    expect(fastNetLogos).toHaveLength(2);
    expect(fastNetLogos[0]).toHaveClass('object-contain');
    expect(fastNetLogos[0]).not.toHaveClass('bg-muted', 'border');
    expect(screen.queryByAltText('AquaRefill logo')).not.toBeInTheDocument();

    // Choosing a category from the dropdown narrows the list; "All" brings it back.
    const user = userEvent.setup();
    await user.click(filter);
    await user.click(await screen.findByRole('option', { name: 'Water refill' }));
    expect(filter).toHaveTextContent('Water refill');
    expect(screen.queryByText('Ngong Fibre Co.')).not.toBeInTheDocument();
    expect(screen.getAllByText('AquaRefill')).toHaveLength(2);

    await user.click(filter);
    await user.click(await screen.findByRole('option', { name: 'All 4' }));
    expect(screen.getAllByText('Ngong Fibre Co.')).toHaveLength(1);
  });
});
