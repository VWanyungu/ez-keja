import { useState } from 'react';
import { Link } from 'react-router-dom';
import clockUrl from '@/assets/icons/clock.svg';
import sealUrl from '@/assets/icons/seal.svg';
import { Glyph } from '@/components/buildings/BuildingCard';
import { useLanguage } from '@/hooks/use-language';
import { formatMoney, startingRentLabel, type GalleryPhoto } from '@/lib/building-summary';
import { cn } from '@/lib/utils';
import type { PublicBuildingPage } from '@/types/building';

interface BuildingBannerProps {
  building: PublicBuildingPage;
  photos: GalleryPhoto[];
  onOpenGallery: (startIndex?: number) => void;
  onOpenMap: () => void;
}

const pillButton =
  'inline-flex items-center gap-2 rounded-full bg-black/65 px-3.5 py-2.5 text-xs font-medium tracking-wide text-white backdrop-blur-md transition-colors duration-300 ease-fluid hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

// Double bezel shared by the management and outdated badges: a hairline glass shell around a small
// round core that carries the icon, so both read as one family of status pills.
const badgeShell =
  'inline-flex items-center gap-2 rounded-full bg-white/10 p-1 pr-3.5 text-xs font-medium tracking-[0.01em] text-white/90 ring-1 ring-white/15 backdrop-blur-md animate-in fade-in-0 slide-in-from-bottom-1 duration-700 ease-fluid motion-reduce:animate-none';
const badgeCore = 'flex size-5 items-center justify-center rounded-full shadow-[inset_0_1px_1px_rgba(255,255,255,0.35)]';

export function BuildingBanner({ building, photos, onOpenGallery, onOpenMap }: BuildingBannerProps) {
  const { t } = useLanguage();
  const [index, setIndex] = useState(0);
  const [copied, setCopied] = useState(false);

  const safeIndex = photos.length > 0 ? index % photos.length : 0;
  const activePhoto = photos[safeIndex];
  const starting = startingRentLabel(building.spaceTypes);
  const managementLabel =
    building.management.type === 'agent' ? t('building.agentManaged') : t('building.landlordManaged');

  const stepPhoto = (delta: number) => {
    if (photos.length <= 1) return;
    setIndex((prev) => (prev + delta + photos.length) % photos.length);
  };

  const handleShare = async () => {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: building.name, url });
        return;
      } catch {
        // User cancelled or share unsupported; fall back to clipboard.
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked in restricted contexts.
    }
  };

  return (
    <section className="relative flex min-h-[540px] flex-col justify-between overflow-hidden bg-foreground px-4 pb-8 pt-[124px] text-white md:min-h-[680px] md:px-10 lg:min-h-[780px] lg:px-20">
      <div aria-hidden className="pointer-events-none absolute inset-0">
        {activePhoto ? (
          <img
            src={activePhoto.urls.full}
            srcSet={`${activePhoto.urls.medium} 800w, ${activePhoto.urls.full} 1600w`}
            sizes="100vw"
            alt={building.name}
            className="size-full object-cover"
          />
        ) : (
          <div className="size-full bg-gradient-to-br from-primary-dark/60 via-background to-background" />
        )}
        <div
          className="absolute inset-0"
          style={{
            backgroundImage:
              'linear-gradient(180deg, rgba(0, 0, 0, 0) 0%, rgba(0, 0, 0, 0) 50%, rgba(5, 13, 13, 0.85) 100%), linear-gradient(180deg, rgba(0, 0, 0, 0.55) 0%, rgba(0, 0, 0, 0) 24%, rgba(0, 0, 0, 0) 100%)',
          }}
        />
      </div>

      {/* Top actions */}
      <div className="relative mx-auto flex w-full max-w-[1280px] items-center justify-between gap-3">
        <Link to="/search" className={pillButton}>
          <svg viewBox="0 0 16 16" fill="none" className="size-4" aria-hidden>
            <path d="M10 3.5L5.5 8 10 12.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>{t('building.back')}</span>
        </Link>

        <button type="button" onClick={handleShare} className={pillButton}>
          <svg viewBox="0 0 16 16" fill="none" className="size-4" aria-hidden>
            <path
              d="M11.5 5.5a1.75 1.75 0 1 0 0-3.5 1.75 1.75 0 0 0 0 3.5ZM4.5 9.75a1.75 1.75 0 1 0 0-3.5 1.75 1.75 0 0 0 0 3.5ZM11.5 14a1.75 1.75 0 1 0 0-3.5 1.75 1.75 0 0 0 0 3.5ZM6.05 8.88l3.9 2.24M9.95 4.88l-3.9 2.24"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          </svg>
          <span>{copied ? t('building.copied') : t('building.share')}</span>
        </button>
      </div>

      {/* Carousel prev/next */}
      {photos.length > 1 && (
        <>
          <button
            type="button"
            aria-label={t('building.prevPhoto')}
            onClick={() => stepPhoto(-1)}
            className="absolute left-4 top-1/2 z-10 flex size-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/35 bg-white/20 text-white backdrop-blur-md transition-colors hover:bg-white/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:left-8"
          >
            <svg viewBox="0 0 16 16" fill="none" className="size-5" aria-hidden>
              <path d="M10 3.5L5.5 8 10 12.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button
            type="button"
            aria-label={t('building.nextPhoto')}
            onClick={() => stepPhoto(1)}
            className="absolute right-4 top-1/2 z-10 flex size-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/35 bg-white/20 text-white backdrop-blur-md transition-colors hover:bg-white/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:right-8"
          >
            <svg viewBox="0 0 16 16" fill="none" className="size-5" aria-hidden>
              <path d="M6 3.5L10.5 8 6 12.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </>
      )}

      {/* Bottom intro & media buttons */}
      <div className="relative mx-auto flex w-full max-w-[1280px] flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className={badgeShell}>
              <span className={cn(badgeCore, 'bg-white/20 text-white')} aria-hidden>
                <svg viewBox="0 0 20 20" fill="none" className="size-3">
                  <circle cx="10" cy="7" r="3" stroke="currentColor" strokeWidth="1.5" />
                  <path d="M4.5 16.5a5.5 5.5 0 0 1 11 0" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              </span>
              <span>
                <span className="font-semibold text-white">{managementLabel}</span>
                {building.management.name && <span className="ml-1.5 font-light">{building.management.name}</span>}
              </span>
            </span>
            {building.outdated && (
              <span role="status" className={badgeShell}>
                <Glyph src={clockUrl} label="" className="size-3 bg-white" wrapperClassName={cn(badgeCore, 'bg-orange')} />
                {t('card.outdated')}
              </span>
            )}
          </div>

          <h1 className="text-3xl font-semibold leading-tight tracking-tight sm:text-4xl lg:text-[44px] lg:leading-[48px]">
            {building.name}
            {/* Inline so the seal stays attached to the last word if a long name wraps, as on the cards. */}
            {building.verification.building === 'verified' && (
              <Glyph
                src={sealUrl}
                label={t('card.verified')}
                className="size-5 bg-primary-bright lg:size-7"
                wrapperClassName="ml-2 inline-block align-[-2px] drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)] lg:align-[-4px]"
              />
            )}
          </h1>

          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[17px] leading-[26px] text-white/90">
            <span>{building.area.name}</span>
            {starting && (
              <span>{t('building.startingFrom', { amount: formatMoney(starting.currencyCode, starting.amount) })}</span>
            )}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {photos.length > 0 && (
            <button type="button" onClick={() => onOpenGallery(safeIndex)} className={pillButton}>
              <svg viewBox="0 0 16 16" fill="none" className="size-4" aria-hidden>
                <rect x="2" y="3" width="12" height="10" rx="2" stroke="currentColor" strokeWidth="1.4" />
                <path d="M4.5 10.5l2.5-2.5 2 2 1.5-1.5 2 2" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span>
                {photos.length === 1 ? t('building.onePhoto') : t('building.photosCount', { count: photos.length })}
              </span>
            </button>
          )}
          <button type="button" onClick={onOpenMap} className={pillButton}>
            <svg viewBox="0 0 16 16" fill="none" className="size-4" aria-hidden>
              <path d="M2 4l4-1.5 4 1.5L14 2.5v9.5l-4 1.5-4-1.5L2 13.5V4Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
            </svg>
            <span>{t('building.map')}</span>
          </button>
        </div>
      </div>
    </section>
  );
}
