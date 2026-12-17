import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '@/test/pass-fixtures';
import type { Access } from '@/types/pass';
import { Locked } from './Locked';

const open: Access = { vacancies: true, contact: true, viewing: true, lockedReason: null };
const needsPass: Access = { vacancies: false, contact: false, viewing: false, lockedReason: 'pass' };
const guest: Access = { ...needsPass, lockedReason: 'login' };

describe('Locked', () => {
  it('shows the real content when the feature is open, or when the payload has no access block', () => {
    renderWithProviders(
      <>
        <Locked feature="contact" access={open}>
          <p>phone</p>
        </Locked>
        <Locked feature="contact" access={undefined}>
          <p>phone too</p>
        </Locked>
      </>,
    );
    expect(screen.getByText('phone')).toBeInTheDocument();
    expect(screen.getByText('phone too')).toBeInTheDocument();
  });

  it('sends a logged-in viewer to /pass with where to return and which feature', () => {
    renderWithProviders(<Locked feature="contact" access={needsPass} returnTo="/buildings/b-1" />);
    expect(screen.getByRole('heading', { name: 'Get a House Hunter Pass' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Get a pass' })).toHaveAttribute('href', '/pass?returnTo=%2Fbuildings%2Fb-1&feature=contact');
  });

  it('sends a guest to log in first, then on to /pass', () => {
    renderWithProviders(<Locked feature="viewing" access={guest} variant="link" returnTo="/buildings/b-1" />);
    const href = screen.getByRole('link', { name: /Log in/ }).getAttribute('href');
    expect(href).toBe(`/login?returnTo=${encodeURIComponent('/pass?returnTo=%2Fbuildings%2Fb-1&feature=viewing')}`);
  });

  it('keeps the chip static so it can sit inside a card link, and names the feature for screen readers', () => {
    renderWithProviders(<Locked feature="vacancies" access={needsPass} variant="chip" />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByText('Needs a pass')).toBeInTheDocument();
    expect(screen.getByText(/Current vacancies/)).toHaveClass('sr-only');
  });
});
