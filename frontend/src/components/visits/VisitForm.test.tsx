import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import * as api from '@/api/visits';
import { renderWithProviders } from '@/test/pass-fixtures';
import { VisitForm } from './VisitForm';

vi.mock('@/api/visits');
// jsdom has no IntersectionObserver, which the scroll reveal needs.
vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });

const TYPES = [
  { id: 'a', name: 'Bedsitter', vacantCount: 2 },
  { id: 'b', name: 'One bedroom', vacantCount: 0 },
] as never;

describe('VisitForm', () => {
  it('needs a photo, then submits a count for every space type and no location', async () => {
    vi.mocked(api.uploadVisitPhoto).mockResolvedValue({ fileId: 'f1', uploadedAt: '2026-12-17T08:00:00Z' });
    vi.mocked(api.recordVisit).mockResolvedValue({ visit: { id: 'v1', buildingId: 'bld', visitedAt: '', confirmedTypes: 2, changedTypes: 0 }, earnedKes: 50, changes: [] } as never);
    const onRecorded = vi.fn();
    const { container } = renderWithProviders(<VisitForm buildingId="bld" spaceTypes={TYPES} onRecorded={onRecorded} />);

    const submit = screen.getByRole('button', { name: /Record visit/ });
    expect(submit).toBeDisabled();
    expect(screen.getByText('Bedsitter')).toBeInTheDocument();
    expect(screen.getByText('One bedroom')).toBeInTheDocument();

    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const input = container.querySelector('input[type=file]') as HTMLInputElement;
    expect(input.getAttribute('capture')).toBe('environment');
    await userEvent.upload(input, new File(['x'], 'p.jpg', { type: 'image/jpeg' }));
    await screen.findByText(/Stamped/);
    expect(submit).toBeEnabled();
    await userEvent.click(submit);

    await vi.waitFor(() => expect(onRecorded).toHaveBeenCalled());
    expect(vi.mocked(api.recordVisit).mock.calls[0]![0]).toEqual({ buildingId: 'bld', photoFileId: 'f1', counts: [{ spaceTypeId: 'a', vacantCount: 2 }, { spaceTypeId: 'b', vacantCount: 0 }] });
  });
});
