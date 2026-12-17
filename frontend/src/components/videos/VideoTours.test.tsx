import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@/components/i18n/LanguageProvider';
import type { VideoTour } from '@/types/videos';
import { VideoTours } from './VideoTours';

let query: { data?: VideoTour[] } = {};
const useVideoTours = vi.fn((_id: string, _enabled?: boolean) => query);
vi.mock('@/hooks/queries/use-videos', () => ({ useVideoTours: (id: string, enabled?: boolean) => useVideoTours(id, enabled) }));

const poster = { thumb: '/t.webp', medium: '/m.webp', full: '/f.webp' };
const tour = (id: string, unitId: string | null, title: string | null = id): VideoTour => ({ id, title, unitId, durationSeconds: 65, recordedAt: '2026-12-12T10:00:00Z', poster, url: `https://media/${id}.mp4` });
const renderTours = (props: Partial<React.ComponentProps<typeof VideoTours>> = {}) =>
  render(
    <LanguageProvider>
      <VideoTours buildingId="b1" {...props} />
    </LanguageProvider>,
  );

describe('VideoTours', () => {
  beforeEach(() => {
    query = {};
    useVideoTours.mockClear();
  });

  it('renders nothing with zero videos, while loading and when the call fails', () => {
    query = { data: [] };
    expect(renderTours().container).toBeEmptyDOMElement();
    query = {};
    expect(renderTours().container).toBeEmptyDOMElement();
  });

  it('shows poster cards with title, length and filmed date, and mounts no <video> until play', async () => {
    query = { data: [tour('a', null, 'Compound walk')] };
    const { container } = renderTours();
    expect(screen.getByRole('heading', { name: 'Video tours' })).toBeInTheDocument();
    expect(screen.getByText('Compound walk', { selector: 'h3' })).toBeInTheDocument();
    expect(screen.getByText(/1:05 · Filmed 12 Dec/)).toBeInTheDocument();
    expect(container.querySelector('img')).toHaveAttribute('loading', 'lazy');
    expect(container.querySelector('video')).toBeNull();

    await userEvent.setup().click(screen.getByRole('button', { name: 'Play Compound walk' }));
    const video = container.querySelector('video')!;
    expect(video).toHaveAttribute('src', 'https://media/a.mp4');
    expect(video).toHaveAttribute('controls');
    expect(video).toHaveAttribute('playsinline');
  });

  it('offers retry and a direct link when playback fails', async () => {
    query = { data: [tour('a', null)] };
    const { container } = renderTours();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Play/ }));
    container.querySelector('video')!.dispatchEvent(new Event('error'));
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be played');
    expect(screen.getByRole('link', { name: 'Open the video file' })).toHaveAttribute('href', 'https://media/a.mp4');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(container.querySelector('video')).not.toBeNull();
  });

  it('lists a unit\'s tours first then the building\'s, and uses given videos without fetching', () => {
    renderTours({ unitId: 'u1', videos: [tour('b', null), tour('x', 'u2'), tour('u', 'u1')] });
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['u', 'b']);
    expect(useVideoTours).toHaveBeenCalledWith('b1', false);
  });
});
