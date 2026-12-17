import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getSession } from '@/api/auth';
import { ApiError } from '@/api/client';
import { bookSlot, listBuildingSessions, listSessionSlots } from '@/api/viewing-queue';
import { renderWithProviders } from '@/test/pass-fixtures';
import type { ViewingSession } from '@/types/viewing-queue';
import { BookViewingPanel } from './BookViewingPanel';

vi.mock('@/api/auth', () => ({ getSession: vi.fn() }));
vi.mock('@/api/viewing-queue', () => ({ listBuildingSessions: vi.fn(), listSessionSlots: vi.fn(), bookSlot: vi.fn() }));

const SESSION: ViewingSession = {
  id: 's1',
  buildingId: 'b1',
  startsAt: '2027-02-01T07:00:00Z',
  endsAt: '2027-02-01T09:00:00Z',
  slotMinutes: 30,
  capacityPerSlot: 2,
  priorityEnabled: false,
  status: 'open',
  cancelledAt: null,
  createdAt: '2027-01-01T00:00:00Z',
};
const TYPES = [{ id: 't1', name: 'Bedsitter', vacantCount: 2 }];
const ME = { id: 'u1' } as Awaited<ReturnType<typeof getSession>>;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getSession).mockResolvedValue(ME);
  vi.mocked(listBuildingSessions).mockResolvedValue([SESSION]);
  vi.mocked(listSessionSlots).mockResolvedValue([
    { startsAt: '2027-02-01T07:00:00Z', remaining: 0 },
    { startsAt: '2027-02-01T07:30:00Z', remaining: 1 },
  ]);
});

describe('BookViewingPanel', () => {
  it('asks a guest to log in and does not load sessions', async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    renderWithProviders(<BookViewingPanel buildingId="b1" spaceTypes={TYPES} />);
    expect(await screen.findByRole('link', { name: 'Log in to book' })).toHaveAttribute('href', '/login?returnTo=%2F'); // back to the page the guest was on
    expect(listBuildingSessions).not.toHaveBeenCalled();
  });

  it('says so when every space type is fully let', async () => {
    renderWithProviders(<BookViewingPanel buildingId="b1" spaceTypes={[{ id: 't1', name: 'Bedsitter', vacantCount: 0 }]} />);
    expect(await screen.findByText(/fully let/)).toBeInTheDocument();
  });

  it('shows the pass notice when the API answers PASS_REQUIRED', async () => {
    vi.mocked(listBuildingSessions).mockRejectedValue(new ApiError(403, 'Pass needed', { requirement: 'vacancies', loggedIn: true }, 'PASS_REQUIRED'));
    renderWithProviders(<BookViewingPanel buildingId="b1" spaceTypes={TYPES} />);
    expect(await screen.findByText('Booking a viewing needs an Azkeja pass.')).toBeInTheDocument();
  });

  it('says there are no viewing times when there are no sessions', async () => {
    vi.mocked(listBuildingSessions).mockResolvedValue([]);
    renderWithProviders(<BookViewingPanel buildingId="b1" spaceTypes={TYPES} />);
    expect(await screen.findByText(/has not opened any viewing times/)).toBeInTheDocument();
  });

  it('disables a full slot, books a free one and shows the queue position', async () => {
    vi.mocked(bookSlot).mockResolvedValue({
      viewingId: 'v1',
      sessionId: 's1',
      status: 'accepted',
      slotStart: '2027-02-01T07:30:00Z',
      queue: { status: 'waiting', sessionId: 's1', slotStart: '2027-02-01T07:30:00Z', position: 2, ahead: 1, priority: false },
    });
    const user = userEvent.setup();
    renderWithProviders(<BookViewingPanel buildingId="b1" spaceTypes={TYPES} />);

    const slots = await screen.findAllByRole('button', { name: /\d/ });
    expect(slots[0]).toBeDisabled();
    const submit = screen.getByRole('button', { name: 'Book this slot' });
    expect(submit).toBeDisabled();

    await user.click(slots[1]);
    await user.click(submit);

    expect(await screen.findByText('You are number 2')).toBeInTheDocument();
    expect(screen.getByText('1 person ahead of you')).toBeInTheDocument();
    expect(bookSlot).toHaveBeenCalledWith('s1', { spaceTypeId: 't1', slotStart: '2027-02-01T07:30:00Z' });
  });

  it('shows the reason inline when the slot was just taken', async () => {
    vi.mocked(bookSlot).mockRejectedValue(new ApiError(409, 'full', undefined, 'SLOT_FULL'));
    const user = userEvent.setup();
    renderWithProviders(<BookViewingPanel buildingId="b1" spaceTypes={TYPES} />);

    const slots = await screen.findAllByRole('button', { name: /\d/ });
    await user.click(slots[1]);
    await user.click(screen.getByRole('button', { name: 'Book this slot' }));

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('That slot was just taken. Pick another time.'));
  });
});
