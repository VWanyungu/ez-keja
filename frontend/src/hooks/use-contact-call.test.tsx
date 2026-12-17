import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sendAdEvent } from '@/api/ads';
import { recordContactEvent } from '@/api/buildings';
import { ApiError } from '@/api/client';
import { BuildingContactDialog } from '@/components/buildings/BuildingMediaModals';
import { rememberFeatured } from '@/lib/featured';
import { renderWithProviders } from '@/test/pass-fixtures';
import type { PublicContact } from '@/types/building';
import { useContactCall } from './use-contact-call';

vi.mock('@/api/ads', () => ({ sendAdEvent: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@/api/buildings', () => ({ recordContactEvent: vi.fn().mockResolvedValue(undefined) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

const unit = { id: 'st-1', name: 'Bedsitter' };

function Harness({ buildingId, contact }: { buildingId: string; contact: PublicContact | null }) {
  const call = useContactCall(buildingId);
  const { pathname, search } = useLocation();
  return (
    <>
      <p>{`at ${pathname}${search}`}</p>
      <button type="button" onClick={() => call.call(unit, contact)}>
        call
      </button>
      {call.target && <BuildingContactDialog open contact={contact} spaceTypeName={call.target.name} onClose={call.close} />}
    </>
  );
}

const renderHarness = (buildingId: string, contact: PublicContact | null) =>
  renderWithProviders(
    <Routes>
      <Route path="/buildings/:id" element={<Harness buildingId={buildingId} contact={contact} />} />
      <Route path="*" element={<Harness buildingId={buildingId} contact={contact} />} />
    </Routes>,
    `/buildings/${buildingId}?tab=spaces`,
  );

describe('the call button', () => {
  beforeEach(() => {
    vi.mocked(sendAdEvent).mockClear();
    vi.mocked(recordContactEvent).mockReset().mockResolvedValue(undefined);
  });

  it('shows a guest no number, counts nothing, and brings them back after login', async () => {
    renderHarness('b-10', { displayName: 'Jane', phone: null, phoneRequiresLogin: true });
    await userEvent.setup().click(screen.getByRole('button', { name: 'call' }));
    expect(screen.getByRole('link', { name: 'Log in to view phone' })).toHaveAttribute(
      'href',
      `/login?returnTo=${encodeURIComponent('/buildings/b-10?tab=spaces')}`,
    );
    expect(recordContactEvent).not.toHaveBeenCalled();
  });

  it('shows the number to a logged-in viewer and records the tap, with no ad event for an ordinary building', async () => {
    renderHarness('b-11', { displayName: 'Jane', phone: '+254700111222', phoneRequiresLogin: false });
    await userEvent.setup().click(screen.getByRole('button', { name: 'call' }));
    expect(screen.getByText('+254700111222')).toBeInTheDocument();
    expect(recordContactEvent).toHaveBeenCalledWith('b-11', 'st-1');
    expect(sendAdEvent).not.toHaveBeenCalled();
  });

  it('counts the phone tap for a building opened from a featured card', async () => {
    rememberFeatured('b-12');
    renderHarness('b-12', { displayName: 'Jane', phone: '+254700111222', phoneRequiresLogin: false });
    await userEvent.setup().click(screen.getByRole('button', { name: 'call' }));
    expect(vi.mocked(sendAdEvent).mock.calls[0][0]).toEqual({ kind: 'phone_tap', type: 'featured_building', id: 'b-12' });
  });

  it('sends the visitor to the pass when the API says one is needed, and closes the dialog', async () => {
    vi.mocked(recordContactEvent).mockRejectedValue(new ApiError(403, 'A House Hunter Pass is required.', undefined, 'PASS_REQUIRED'));
    renderHarness('b-13', { displayName: 'Jane', phone: '+254700111222', phoneRequiresLogin: false });
    await userEvent.setup().click(screen.getByRole('button', { name: 'call' }));
    await waitFor(() =>
      expect(screen.getByText(`at /pass?returnTo=${encodeURIComponent('/buildings/b-13?tab=spaces')}&feature=contact`)).toBeInTheDocument(),
    );
  });
});
