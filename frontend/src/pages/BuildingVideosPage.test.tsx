import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@/components/i18n/LanguageProvider';
import type { ManagedVideo } from '@/types/videos';
import BuildingVideosPage from './BuildingVideosPage';

let user: { roles: string[]; agentType?: string | null } = { roles: ['agent'], agentType: 'agent' };
let videos: ManagedVideo[] = [];
const removeMutate = vi.fn();

// jsdom has no IntersectionObserver, which the scroll reveal needs.
vi.mock('@/components/shared/Reveal', () => ({ Reveal: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('@/hooks/queries/use-session', () => ({ useSession: () => ({ user, isPending: false }) }));
vi.mock('@/hooks/queries/use-lister', () => ({ useBuildingDetail: () => ({ data: { id: 'b1', name: 'Mountain View', spaceTypes: [{ id: 'u1', name: 'Bedsitter', removedAt: null }] } }) }));
vi.mock('@/hooks/queries/use-videos', () => ({
  useManagedVideos: () => ({ data: videos, isPending: false, isError: false, refetch: vi.fn() }),
  useRemoveVideo: () => ({ mutate: removeMutate, isPending: false, variables: undefined }),
  useUploadVideo: () => ({ mutateAsync: vi.fn(), isPending: false, phase: 'idle', progress: 0, cancel: vi.fn() }),
}));

const video = (over: Partial<ManagedVideo>): ManagedVideo => ({
  id: 'v1', title: 'Walk', spaceTypeId: null, status: 'ready', failReason: null, durationSeconds: 30, recordedAt: null, sortOrder: 0,
  poster: null, url: 'https://media/v1.mp4', createdAt: new Date().toISOString(), ...over,
});

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/lister/buildings/b1/videos']}>
      <LanguageProvider>
        <Routes>
          <Route path="/lister/buildings/:buildingId/videos" element={<BuildingVideosPage />} />
        </Routes>
      </LanguageProvider>
    </MemoryRouter>,
  );

describe('BuildingVideosPage', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} }); // Radix checkbox
    user = { roles: ['agent'], agentType: 'agent' };
    videos = [];
  });

  it('shows status chips and the reason a video failed', () => {
    videos = [video({}), video({ id: 'v2', title: 'Slow', status: 'processing' }), video({ id: 'v3', title: 'Bad', status: 'failed', failReason: 'too_long' })];
    renderPage();
    expect(screen.getByText('Ready')).toBeInTheDocument();
    expect(screen.getByText('Processing')).toBeInTheDocument();
    expect(screen.getByText('Failed')).toBeInTheDocument();
    expect(screen.getByText(/video was too long/)).toBeInTheDocument();
  });

  it('gives an agent the upload form and remove buttons', () => {
    videos = [video({})];
    renderPage();
    expect(screen.getByRole('heading', { name: 'Add a video' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove' })).toBeInTheDocument();
    expect(screen.getByLabelText('About which unit (optional)')).toBeInTheDocument();
  });

  it('is read-only for a landlord and for a caretaker', () => {
    videos = [video({})];
    for (const who of [{ roles: ['landlord'] }, { roles: ['agent'], agentType: 'caretaker' }]) {
      user = who;
      const { unmount } = renderPage();
      expect(screen.queryByRole('heading', { name: 'Add a video' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Watch' })).toBeInTheDocument();
      unmount();
    }
  });

  it('replaces the form with a note at five videos', () => {
    videos = Array.from({ length: 5 }, (_, i) => video({ id: `v${i}` }));
    renderPage();
    expect(screen.getByText(/already has 5 video tours/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Upload video' })).not.toBeInTheDocument();
  });
});
