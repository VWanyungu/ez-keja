import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@/components/i18n/LanguageProvider';
import { RatingSummary } from './RatingSummary';
import { ReviewForm } from './ReviewForm';

const wrap = (ui: React.ReactElement) => render(<LanguageProvider>{ui}</LanguageProvider>);

describe('RatingSummary', () => {
  it('renders nothing compact, and a note in full, when there are no reviews', () => {
    const { container } = wrap(<RatingSummary summary={{ average: null, count: 0 }} compact />);
    expect(container).toBeEmptyDOMElement();
    wrap(<RatingSummary summary={{ average: null, count: 0 }} />);
    expect(screen.getByText('No reviews yet.')).toBeInTheDocument();
  });

  it('hides the average under three reviews and shows only the count', () => {
    wrap(<RatingSummary summary={{ average: null, count: 2 }} compact />);
    expect(screen.getByText('2 reviews')).toBeInTheDocument();
    expect(screen.queryByText(/\d\.\d/)).not.toBeInTheDocument();
  });

  it('shows the average and the count from three reviews', () => {
    wrap(<RatingSummary summary={{ average: 4.3, count: 7 }} compact />);
    expect(screen.getByText('4.3')).toBeInTheDocument();
    expect(screen.getByText('(7)')).toBeInTheDocument();
  });
});

describe('ReviewForm', () => {
  it('asks for a rating before saving', async () => {
    const onSubmit = vi.fn();
    wrap(<ReviewForm onSubmit={onSubmit} />);
    await userEvent.click(screen.getByRole('button', { name: 'Post review' }));
    expect(await screen.findByText('Choose 1 to 5 stars')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('refuses a text under 10 characters but accepts a rating alone', async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    wrap(<ReviewForm onSubmit={onSubmit} />);
    await user.click(screen.getByRole('radio', { name: '4 out of 5 stars' }));
    await user.type(screen.getByRole('textbox'), 'ok');
    await user.click(screen.getByRole('button', { name: 'Post review' }));
    expect(await screen.findByText(/at least 10 characters/)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();

    await user.clear(screen.getByRole('textbox'));
    await user.click(screen.getByRole('button', { name: 'Post review' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ rating: 4 }));
  });
});
