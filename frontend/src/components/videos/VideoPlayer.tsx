import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/hooks/use-language';
import { cn } from '@/lib/utils';
import type { PhotoUrls } from '@/types/lister';
import { formatDuration } from './file-checks';

interface VideoPlayerProps {
  /** Progressive MP4. */
  src: string;
  poster?: PhotoUrls | null;
  /** Names the play button for screen readers. */
  title: string;
  durationSeconds?: number | null;
  className?: string;
}

type PlayerState = 'idle' | 'playing' | 'error';

/** The connection asks to save data: do not fetch even the metadata until the viewer presses play. */
const saveData = () => (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

/**
 * A poster until the viewer presses play. The <video> element is only mounted then, so a page of tours costs
 * posters (lazy images), never video bytes. Then: loading, playing (native controls), or an error with retry and a direct link.
 */
export function VideoPlayer({ src, poster, title, durationSeconds, className }: VideoPlayerProps) {
  const { t } = useLanguage();
  const [state, setState] = useState<PlayerState>('idle');
  const [loading, setLoading] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const frame = cn('relative aspect-video w-full overflow-hidden rounded-2xl bg-muted', className);

  if (state === 'error') {
    return (
      <div role="alert" className={cn(frame, 'flex flex-col items-center justify-center gap-3 p-4 text-center')}>
        <p className="text-sm text-muted-foreground">{t('videos.player.error')}</p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Button
            type="button"
            variant="soft"
            onClick={() => {
              setAttempt((n) => n + 1);
              setLoading(true);
              setState('playing');
            }}
          >
            {t('videos.player.retry')}
          </Button>
          <a href={src} target="_blank" rel="noreferrer" className="text-sm font-medium text-accent-foreground underline underline-offset-2">
            {t('videos.player.direct')}
          </a>
        </div>
      </div>
    );
  }

  if (state === 'playing') {
    return (
      <div className={frame}>
        <video
          key={attempt}
          src={src}
          poster={poster?.full}
          controls
          autoPlay
          playsInline
          preload={saveData() ? 'none' : 'metadata'}
          aria-label={title}
          onWaiting={() => setLoading(true)}
          onCanPlay={() => setLoading(false)}
          onPlaying={() => setLoading(false)}
          onError={() => setState('error')}
          className="size-full bg-black object-contain"
        />
        {loading && (
          <div role="status" aria-label={t('videos.player.loading')} className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="size-8 animate-spin rounded-full border-2 border-white/40 border-t-white" />
          </div>
        )}
      </div>
    );
  }

  return (
    <button
      type="button"
      aria-label={t('videos.player.play', { title })}
      onClick={() => {
        setLoading(true);
        setState('playing');
      }}
      className={cn(frame, 'group block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2')}
    >
      {poster && (
        <img
          src={poster.medium}
          alt=""
          loading="lazy"
          decoding="async"
          className="size-full object-cover transition-transform duration-700 ease-fluid group-hover:scale-[1.03] motion-reduce:transition-none"
        />
      )}
      <span className="absolute inset-0 flex items-center justify-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-background/90 text-foreground transition-transform duration-500 ease-fluid group-hover:scale-110 group-active:scale-95">
          <svg viewBox="0 0 20 20" className="ml-0.5 size-5" fill="currentColor" aria-hidden>
            <path d="M6 4.2v11.6a.6.6 0 0 0 .92.5l9-5.8a.6.6 0 0 0 0-1l-9-5.8A.6.6 0 0 0 6 4.2Z" />
          </svg>
        </span>
      </span>
      {durationSeconds != null && (
        <span className="absolute bottom-3 right-3 rounded-full bg-foreground/75 px-2.5 py-1 text-xs font-medium tabular-nums text-background">
          {formatDuration(durationSeconds)}
        </span>
      )}
    </button>
  );
}
