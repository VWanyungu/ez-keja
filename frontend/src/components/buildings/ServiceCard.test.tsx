import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sendAdEvent } from '@/api/ads';
import { renderWithProviders } from '@/test/pass-fixtures';
import type { PublicServiceProvider } from '@/types/building';
import { ServiceCard } from './ServiceCard';

vi.mock('@/api/ads', () => ({ sendAdEvent: vi.fn().mockResolvedValue(undefined) }));

const provider = (over: Partial<PublicServiceProvider> = {}): PublicServiceProvider => ({
  id: 'p1',
  name: 'FastNet Wifi',
  contactName: null,
  description: null,
  email: null,
  phone: '+254722410880',
  websiteUrl: null,
  logo: null,
  languages: ['en'],
  category: { id: 'c1', code: 'wifi', nameEn: 'Wi-Fi', nameSw: 'Wi-Fi' },
  featured: false,
  label: null,
  ...over,
});

describe('ServiceCard paid placements', () => {
  beforeEach(() => vi.mocked(sendAdEvent).mockClear());

  it('labels a featured provider and counts the phone tap', async () => {
    renderWithProviders(<ServiceCard provider={provider({ featured: true, label: 'featured' })} />);
    expect(screen.getByText('Featured')).toBeInTheDocument();
    const call = screen.getByRole('link', { name: /Call/ });
    call.addEventListener('click', (e) => e.preventDefault()); // jsdom cannot follow tel:
    await userEvent.setup().click(call);
    expect(vi.mocked(sendAdEvent).mock.calls[0][0]).toEqual({ kind: 'phone_tap', type: 'featured_provider', id: 'p1' });
  });

  it('has no label and sends nothing for an ordinary provider', async () => {
    renderWithProviders(<ServiceCard provider={provider()} />);
    expect(screen.queryByText('Featured')).not.toBeInTheDocument();
    const call = screen.getByRole('link', { name: /Call/ });
    call.addEventListener('click', (e) => e.preventDefault());
    await userEvent.setup().click(call);
    expect(sendAdEvent).not.toHaveBeenCalled();
  });
});
