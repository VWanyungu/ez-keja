import { useState } from 'react';
import { useLanguage } from '@/hooks/use-language';
import type { GalleryPhoto } from '@/lib/building-summary';
import { cn } from '@/lib/utils';

interface UnitGalleryProps {
  photos: GalleryPhoto[];
  alt: string;
  /** Shown in the frame when the space type has no photos. */
  emptyLabel: string;
  onOpen: (index: number) => void;
}

const glass =
  'absolute flex size-11 items-center justify-center rounded-full border border-white/35 bg-white/20 text-white backdrop-blur-md transition-[transform,background-color] duration-500 ease-fluid hover:bg-white/30 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

const THUMBS = 4;

/** Double-bezel gallery: a large frame in a hairline tray, with a strip of up to four thumbnails below. */
export function UnitGallery({ photos, alt, emptyLabel, onOpen }: UnitGalleryProps) {
  const { t } = useLanguage();
  const [index, setIndex] = useState(0);

  const safeIndex = photos.length > 0 ? index % photos.length : 0;
  const active = photos[safeIndex];
  const step = (delta: number) => setIndex((prev) => (prev + delta + photos.length) % photos.length);
  const hidden = photos.length - THUMBS;

  return (
    <div className="flex flex-col gap-3">
      <div>
        <div className="group relative h-[300px] overflow-hidden rounded-[28px] bg-muted sm:h-[420px] lg:h-[540px]">
          {active ? (
            <img
              key={active.id}
              src={active.urls.medium}
              srcSet={`${active.urls.medium} 800w, ${active.urls.full} 1600w`}
              sizes="(min-width: 1024px) 760px, 100vw"
              alt={alt}
              className="size-full object-cover transition-transform duration-[1200ms] ease-fluid animate-in fade-in-0 group-hover:scale-[1.02] motion-reduce:animate-none motion-reduce:transition-none"
            />
          ) : (
            <div className="flex size-full items-center justify-center text-sm text-muted-foreground">{emptyLabel}</div>
          )}

          {active && (
            <>
              <button
                type="button"
                aria-label={t('unit.expand')}
                onClick={() => onOpen(safeIndex)}
                className={cn(glass, 'right-4 top-4')}
              >
                <svg viewBox="0 0 20 20" fill="none" className="size-5" aria-hidden>
                  <path d="M12 3.5h4.5V8M8 16.5H3.5V12M16.5 3.5l-5 5M3.5 16.5l5-5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>

              {photos.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label={t('building.prevPhoto')}
                    onClick={() => step(-1)}
                    className={cn(glass, 'left-4 top-1/2 -translate-y-1/2')}
                  >
                    <svg viewBox="0 0 16 16" fill="none" className="size-5" aria-hidden>
                      <path d="M10 3.5L5.5 8 10 12.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    aria-label={t('building.nextPhoto')}
                    onClick={() => step(1)}
                    className={cn(glass, 'right-4 top-1/2 -translate-y-1/2')}
                  >
                    <svg viewBox="0 0 16 16" fill="none" className="size-5" aria-hidden>
                      <path d="M6 3.5L10.5 8 6 12.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                </>
              )}

              <span className="absolute bottom-4 left-4 rounded-full border border-white/35 bg-white/20 px-3 py-1.5 text-xs font-medium tabular-nums tracking-wide text-white backdrop-blur-md">
                {safeIndex + 1} / {photos.length}
              </span>
            </>
          )}
        </div>
      </div>

      {photos.length > 1 && (
        <div className="grid grid-cols-4 gap-2 sm:gap-3">
          {photos.slice(0, THUMBS).map((photo, i) => {
            const isLast = i === THUMBS - 1 && hidden > 0;
            return (
              <button
                key={photo.id}
                type="button"
                aria-label={t('unit.photoN', { n: i + 1 })}
                aria-current={i === safeIndex}
                onClick={() => (isLast ? onOpen(i) : setIndex(i))}
                className={cn(
                  'relative h-16 overflow-hidden rounded-[18px] bg-muted ring-offset-2 ring-offset-background transition-[transform,box-shadow,opacity] duration-500 ease-fluid active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-[96px] lg:h-[120px]',
                  i === safeIndex ? 'ring-2 ring-primary' : 'opacity-90 hover:opacity-100',
                )}
              >
                <img src={photo.urls.thumb} alt="" loading="lazy" className="size-full object-cover" />
                {isLast && (
                  <span className="absolute inset-0 flex items-center justify-center bg-foreground/70 text-sm font-medium text-background">
                    {t('unit.morePhotos', { count: hidden })}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
