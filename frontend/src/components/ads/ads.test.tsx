import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LanguageProvider } from '@/components/i18n/LanguageProvider';
import { BannerView } from './BannerSlot';
import { FeaturedBadge } from './FeaturedBadge';
import type { Banner } from '@/types/ads';

const wrap = (ui: React.ReactElement) => render(<LanguageProvider>{ui}</LanguageProvider>);
const BANNER: Banner = { id: 'a1', label: 'sponsored', image: 'https://cdn.example.com/a.png', width: 728, height: 90, alt: 'Cheap movers' };

describe('FeaturedBadge', () => {
  it('shows the label it is given', () => {
    wrap(<FeaturedBadge label="featured" />);
    expect(screen.getByText('Featured')).toBeInTheDocument();
  });

  it('renders nothing without a valid label', () => {
    const { container } = wrap(<FeaturedBadge label={null} />);
    expect(container).toBeEmptyDOMElement();
    const other = wrap(<FeaturedBadge label={'promo' as never} />);
    expect(other.container).toBeEmptyDOMElement();
  });
});

describe('BannerView', () => {
  it('labels the banner Sponsored and marks the link sponsored', () => {
    wrap(<BannerView banner={BANNER} />);
    expect(screen.getByText('Sponsored')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Cheap movers' })).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('rel', expect.stringContaining('sponsored'));
  });

  it('refuses to render a banner that is not labelled sponsored', () => {
    const { container } = wrap(<BannerView banner={{ ...BANNER, label: 'other' as never }} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('banner click path', () => {
  it('points the link at the API click path, which is served outside the api-v check (a plain link cannot send the header)', () => {
    wrap(<BannerView banner={BANNER} />);
    const href = screen.getByRole('link').getAttribute('href') ?? '';
    expect(new URL(href).pathname).toBe('/ads/banners/a1/click');
    expect(href).not.toMatch(/\/v1\//);
  });
});
