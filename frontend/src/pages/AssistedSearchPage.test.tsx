import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import * as api from '@/api/assisted-search';
import { ApiError } from '@/api/client';
import { renderWithProviders } from '@/test/pass-fixtures';
import AssistedSearchPage from './AssistedSearchPage';

vi.mock('@/api/assisted-search');
// jsdom has no IntersectionObserver, which the scroll reveal needs.
vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });

describe('AssistedSearchPage', () => {
  it('shows a calm "not available" message when the feature is switched off', async () => {
    vi.mocked(api.listMySearches).mockRejectedValue(new ApiError(404, 'off', undefined, 'FEATURE_DISABLED'));
    renderWithProviders(<AssistedSearchPage />);
    expect(await screen.findByText('Assisted search is not available yet')).toBeInTheDocument();
  });
});
