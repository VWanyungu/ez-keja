import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@/components/i18n/LanguageProvider';
import { ResultsToolbar } from './ResultsToolbar';

function renderToolbar(props: Partial<React.ComponentProps<typeof ResultsToolbar>> = {}) {
  const onToggleMap = vi.fn();
  const result = render(
    <LanguageProvider>
      <ResultsToolbar total={34} showMap onToggleMap={onToggleMap} {...props} />
    </LanguageProvider>,
  );
  return { ...result, onToggleMap };
}

describe('ResultsToolbar', () => {
  it('renders the results count and map toggle, and no sort control (it lives in the filters)', () => {
    renderToolbar({ total: 411, showMap: true });
    expect(screen.getByText('411 results')).toBeInTheDocument();
    const toggle = screen.getByRole('switch', { name: 'Map' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByText('Sort by:')).not.toBeInTheDocument();
  });

  it('uses singular count for 1 result and omits count when loading', () => {
    const { rerender } = renderToolbar({ total: 1 });
    expect(screen.getByText('1 result')).toBeInTheDocument();

    rerender(
      <LanguageProvider>
        <ResultsToolbar total={undefined} showMap onToggleMap={vi.fn()} />
      </LanguageProvider>,
    );
    expect(screen.queryByText(/result/)).not.toBeInTheDocument();
  });

  it('calls onToggleMap when the map switch is clicked', async () => {
    const user = userEvent.setup();
    const { onToggleMap } = renderToolbar({ showMap: true });
    await user.click(screen.getByRole('switch', { name: 'Map' }));
    expect(onToggleMap).toHaveBeenCalledWith(false);
  });
});
