import { useEffect, useRef } from 'react';
import { Map as MapLibreMap, Marker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import pinUrl from '@/assets/icons/pin.svg';
import { useTheme } from '@/hooks/use-theme';
import { MAP_STYLE_URLS, resolveMapTransform } from '@/lib/map-style';
import { cn } from '@/lib/utils';

interface Point {
  lat: number;
  lng: number;
}

interface LocationPickerProps {
  value: Point | null;
  /** Where to look while there is no pin: the chosen area's centre. */
  fallback: Point | null;
  onChange: (point: Point) => void;
  label: string;
  className?: string;
}

// Ngong town, for a brand-new building with no area yet.
const NGONG: Point = { lat: -1.3617, lng: 36.6569 };

function buildPin(): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'flex size-10 cursor-grab items-center justify-center rounded-full bg-primary shadow-cta active:cursor-grabbing';
  const icon = document.createElement('img');
  icon.src = pinUrl;
  icon.alt = '';
  icon.className = 'size-5';
  el.appendChild(icon);
  return el;
}

/**
 * A MapLibre map with one draggable pin. Clicking the map moves the pin too, since dragging is hard on touch screens.
 * The map is optional: the latitude and longitude inputs beside it are the keyboard (and no-map) way to set the pin.
 */
export function LocationPicker({ value, fallback, onChange, label, className }: LocationPickerProps) {
  const { resolvedTheme } = useTheme();
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const themeRef = useRef(resolvedTheme);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });

  const start = value ?? fallback ?? NGONG;

  // One map for the life of the component.
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;
    const map = new MapLibreMap({
      container: el,
      style: MAP_STYLE_URLS[themeRef.current],
      transformStyle: resolveMapTransform(themeRef.current),
      center: [start.lng, start.lat],
      zoom: value ? 15 : 13,
      attributionControl: { compact: true },
    });
    map.on('click', (e) => onChangeRef.current({ lat: e.lngLat.lat, lng: e.lngLat.lng }));
    mapRef.current = map;
    const observer = new ResizeObserver(() => map.resize());
    observer.observe(el);
    return () => {
      observer.disconnect();
      markerRef.current?.remove();
      markerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
    // Only the first position matters here; later ones are handled by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || themeRef.current === resolvedTheme) return;
    themeRef.current = resolvedTheme;
    map.setStyle(MAP_STYLE_URLS[resolvedTheme], { transformStyle: resolveMapTransform(resolvedTheme) });
  }, [resolvedTheme]);

  // Keep the pin on the value; recentre only when the value came from outside (an area change, a click far away), not from a drag.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !value) return;
    let marker = markerRef.current;
    if (!marker) {
      marker = new Marker({ element: buildPin(), draggable: true, anchor: 'center' }).setLngLat([value.lng, value.lat]).addTo(map);
      marker.on('dragend', () => {
        const { lat, lng } = marker!.getLngLat();
        onChangeRef.current({ lat, lng });
      });
      markerRef.current = marker;
      return;
    }
    const at = marker.getLngLat();
    // The form holds the pin rounded to six decimals, so a drag that just ended differs from it by less than that.
    if (Math.abs(at.lat - value.lat) < 1e-6 && Math.abs(at.lng - value.lng) < 1e-6) return;
    marker.setLngLat([value.lng, value.lat]);
    map.easeTo({ center: [value.lng, value.lat], duration: 450 });
  }, [value]);

  // No pin yet: follow the area.
  useEffect(() => {
    if (!value && fallback) mapRef.current?.easeTo({ center: [fallback.lng, fallback.lat], zoom: 13, duration: 450 });
  }, [value, fallback]);

  return (
    <div role="application" aria-label={label} className={cn('relative isolate overflow-hidden rounded-2xl bg-muted', className)}>
      <div ref={containerRef} className="size-full" />
    </div>
  );
}
