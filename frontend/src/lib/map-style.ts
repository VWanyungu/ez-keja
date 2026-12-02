import { setWorkerUrl, type StyleSpecification } from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

// Vite pre-bundles maplibre-gl into .vite/deps/, breaking its relative worker URL lookup.
setWorkerUrl(maplibreWorkerUrl);

export const MAP_STYLE_URLS = {
  dark: 'https://tiles.openfreemap.org/styles/dark',
  light: 'https://tiles.openfreemap.org/styles/positron',
} as const;

const DARK_FILL_OVERRIDES: Record<string, string> = {
  water: '#1a2426',
  landuse_residential: '#2a3030',
  landcover_wood: '#27332e',
  landuse_park: '#27332e',
  building: '#323a39',
};

const DARK_LINE_OVERRIDES: Record<string, string> = {
  waterway: '#253639',
  highway_path: '#485251',
  highway_minor: '#4b5655',
  highway_major_casing: '#6d7a78',
  highway_major_inner: '#3c4645',
  highway_major_subtle: '#5a6664',
  highway_motorway_casing: '#7d8a88',
  highway_motorway_inner: '#404b4a',
  highway_motorway_subtle: '#626e6c',
  boundary_state: '#5a6664',
  'boundary_country_z0-4': '#687573',
  'boundary_country_z5-': '#687573',
};

const PROMINENT_LABELS = new Set([
  'place_town',
  'place_city',
  'place_city_large',
  'place_state',
  'place_country_other',
  'place_country_minor',
  'place_country_major',
]);

/** Lift OpenFreeMap's near-black dark defaults to warm charcoal tones with legible labels. */
export function enhanceDarkMapStyle(nextStyle: StyleSpecification): StyleSpecification {
  return {
    ...nextStyle,
    layers: nextStyle.layers.map((layer) => {
      if (layer.type === 'background') {
        return { ...layer, paint: { ...layer.paint, 'background-color': '#242929' } };
      }
      if (layer.type === 'fill' && DARK_FILL_OVERRIDES[layer.id]) {
        return { ...layer, paint: { ...layer.paint, 'fill-color': DARK_FILL_OVERRIDES[layer.id] } };
      }
      if (layer.type === 'line' && DARK_LINE_OVERRIDES[layer.id]) {
        return { ...layer, paint: { ...layer.paint, 'line-color': DARK_LINE_OVERRIDES[layer.id] } };
      }
      if (layer.type === 'symbol' && layer.paint && 'text-color' in layer.paint) {
        return {
          ...layer,
          paint: {
            ...layer.paint,
            'text-color': PROMINENT_LABELS.has(layer.id) ? '#d6dfdf' : '#a8b5b4',
            'text-halo-color': 'rgba(20, 25, 25, 0.88)',
          },
        };
      }
      return layer;
    }),
  };
}

export function resolveMapTransform(theme: 'light' | 'dark') {
  return (_prev: StyleSpecification | undefined, next: StyleSpecification) =>
    theme === 'dark' ? enhanceDarkMapStyle(next) : next;
}
