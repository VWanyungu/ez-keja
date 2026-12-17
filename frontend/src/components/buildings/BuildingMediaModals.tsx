import { useEffect, useRef, useState } from 'react';
import { Map as MapLibreMap, Marker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Link, useLocation } from 'react-router-dom';
import closeUrl from '@/assets/icons/close.svg';
import { loginPath } from '@/components/pass/links';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/hooks/use-language';
import { useTheme } from '@/hooks/use-theme';
import type { GalleryPhoto } from '@/lib/building-summary';
import { MAP_STYLE_URLS, resolveMapTransform } from '@/lib/map-style';
import { cn } from '@/lib/utils';
import type { PublicContact } from '@/types/building';

function useModalEffects(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);
}

interface GalleryModalProps {
  open: boolean;
  photos: GalleryPhoto[];
  initialIndex: number;
  buildingName: string;
  onClose: () => void;
}

export function BuildingGalleryModal({ open, photos, initialIndex, buildingName, onClose }: GalleryModalProps) {
  const { t } = useLanguage();
  const [index, setIndex] = useState(initialIndex);

  useModalEffects(open, onClose);

  if (!open || photos.length === 0) return null;
  const active = photos[index % photos.length]!;
  const labelKey =
    active.label === 'cover'
      ? 'building.photoCover'
      : active.label === 'grounds'
        ? 'building.photoGrounds'
        : active.label === 'surroundings'
          ? 'building.photoSurroundings'
          : 'building.photoSpace';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('building.galleryTitle')}
      className="fixed inset-0 z-50 flex flex-col bg-black/95 text-white backdrop-blur-md"
    >
      <div className="flex items-center justify-between px-4 py-4 md:px-8">
        <div>
          <p className="text-sm font-semibold">{buildingName}</p>
          <p className="text-xs text-white/70">
            {active.caption ? `${t(labelKey)} · ${active.caption}` : t(labelKey)} ({(index % photos.length) + 1}/{photos.length})
          </p>
        </div>
        <button
          type="button"
          aria-label={t('building.close')}
          onClick={onClose}
          className="flex size-10 items-center justify-center rounded-full bg-white/10 transition-colors hover:bg-white/20"
        >
          <img src={closeUrl} alt="" className="size-4 invert" />
        </button>
      </div>

      <div className="relative flex min-h-0 flex-1 items-center justify-center px-4 pb-6 md:px-16">
        <img
          src={active.urls.full}
          alt={active.caption ?? buildingName}
          className="max-h-full max-w-full rounded-2xl object-contain"
        />
        {photos.length > 1 && (
          <>
            <button
              type="button"
              aria-label={t('building.prevPhoto')}
              onClick={() => setIndex((i) => (i - 1 + photos.length) % photos.length)}
              className="absolute left-4 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 hover:bg-white/25"
            >
              <svg viewBox="0 0 16 16" fill="none" className="size-5" aria-hidden>
                <path d="M10 3.5L5.5 8 10 12.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <button
              type="button"
              aria-label={t('building.nextPhoto')}
              onClick={() => setIndex((i) => (i + 1) % photos.length)}
              className="absolute right-4 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 hover:bg-white/25"
            >
              <svg viewBox="0 0 16 16" fill="none" className="size-5" aria-hidden>
                <path d="M6 3.5L10.5 8 6 12.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </>
        )}
      </div>

      {photos.length > 1 && (
        <div className="flex gap-2 overflow-x-auto px-4 pb-5 md:justify-center">
          {photos.map((p, idx) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setIndex(idx)}
              className={cn(
                'size-14 shrink-0 overflow-hidden rounded-lg border-2 transition-opacity',
                idx === index % photos.length ? 'border-primary-bright opacity-100' : 'border-transparent opacity-50 hover:opacity-80',
              )}
            >
              <img src={p.urls.thumb} alt="" className="size-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface LocationModalProps {
  open: boolean;
  buildingName: string;
  areaName: string;
  location: { latitude: number; longitude: number };
  onClose: () => void;
}

export function BuildingLocationModal({ open, buildingName, areaName, location, onClose }: LocationModalProps) {
  const { t } = useLanguage();
  const { resolvedTheme } = useTheme();
  const containerRef = useRef<HTMLDivElement>(null);

  useModalEffects(open, onClose);

  useEffect(() => {
    if (!open || !containerRef.current) return;
    const map = new MapLibreMap({
      container: containerRef.current,
      style: MAP_STYLE_URLS[resolvedTheme],
      transformStyle: resolveMapTransform(resolvedTheme),
      center: [location.longitude, location.latitude],
      zoom: 14,
      attributionControl: { compact: true },
    });

    const el = document.createElement('div');
    el.className = 'rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-white shadow-float ring-2 ring-white';
    el.textContent = buildingName;
    new Marker({ element: el, anchor: 'center' }).setLngLat([location.longitude, location.latitude]).addTo(map);

    return () => {
      map.remove();
    };
  }, [open, resolvedTheme, location.latitude, location.longitude, buildingName]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('building.locationTitle')}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex h-[520px] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-float"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-foreground">{buildingName}</h2>
            <p className="text-xs text-muted-foreground">{areaName}</p>
          </div>
          <button
            type="button"
            aria-label={t('building.close')}
            onClick={onClose}
            className="flex size-9 items-center justify-center rounded-full hover:bg-muted"
          >
            <img src={closeUrl} alt="" className="size-3.5 dark:invert" />
          </button>
        </div>
        <div ref={containerRef} className="min-h-0 flex-1 bg-muted" />
      </div>
    </div>
  );
}

interface ContactDialogProps {
  open: boolean;
  contact: PublicContact | null;
  spaceTypeName?: string;
  onClose: () => void;
}

export function BuildingContactDialog({ open, contact, spaceTypeName, onClose }: ContactDialogProps) {
  const { t } = useLanguage();
  const { pathname, search } = useLocation();
  useModalEffects(open, onClose);

  if (!open || !contact) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('building.contactTitle')}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl border border-border bg-card p-6 shadow-float"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-foreground">{t('building.contactTitle')}</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {spaceTypeName ? `${contact.displayName} · ${spaceTypeName}` : contact.displayName}
            </p>
          </div>
          <button
            type="button"
            aria-label={t('building.close')}
            onClick={onClose}
            className="rounded-full p-1.5 hover:bg-muted"
          >
            <img src={closeUrl} alt="" className="size-3.5 dark:invert" />
          </button>
        </div>

        <div className="mt-5">
          {contact.phone ? (
            <div className="flex items-center justify-between gap-3 rounded-2xl bg-muted px-4 py-3.5">
              <span className="font-mono text-base font-medium text-foreground">{contact.phone}</span>
              <Button asChild size="default">
                <a href={`tel:${contact.phone}`}>{t('building.call')}</a>
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-4 rounded-2xl bg-muted p-4">
              <p className="text-sm text-muted-foreground">{t('building.loginForPhone')}</p>
              <Button asChild className="w-fit">
                <Link to={loginPath(`${pathname}${search}`)}>{t('building.goToLogin')}</Link>
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
