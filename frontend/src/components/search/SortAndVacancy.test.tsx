import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '@/test/pass-fixtures';
import type { Access } from '@/types/pass';
import { SortAndVacancy } from './SortAndVacancy';

const open: Access = { vacancies: true, contact: true, viewing: true, lockedReason: null };
const needsPass: Access = { vacancies: false, contact: false, viewing: false, lockedReason: 'pass' };

describe('SortAndVacancy', () => {
  it('shows the sort label and a vacancy switch that is on unless vacantOnly is false', async () => {
    const onChange = vi.fn();
    const { unmount } = renderWithProviders(<SortAndVacancy values={{ q: 'Ngong' }} onChange={onChange} access={open} />);
    expect(screen.getByText('Sort by:')).toBeInTheDocument();
    const toggle = screen.getByRole('switch', { name: 'Only buildings with a vacancy' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');

    await userEvent.setup().click(toggle);
    expect(onChange).toHaveBeenCalledWith({ q: 'Ngong', vacantOnly: false });
    unmount();

    renderWithProviders(<SortAndVacancy values={{ vacantOnly: false }} onChange={onChange} access={open} />);
    const off = screen.getByRole('switch', { name: 'Only buildings with a vacancy' });
    expect(off).toHaveAttribute('aria-checked', 'false');
    await userEvent.setup().click(off);
    expect(onChange).toHaveBeenLastCalledWith({ vacantOnly: undefined });
  });

  it('has no switch for a viewer without the pass', () => {
    renderWithProviders(<SortAndVacancy values={{}} onChange={vi.fn()} access={needsPass} />);
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });
});
