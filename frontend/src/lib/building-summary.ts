import type { PhotoUrls } from '@/types/search';
import type {
  PublicBuildingPage,
  PublicServiceProvider,
  PublicSpaceType,
} from '@/types/building';

export interface GalleryPhoto {
  id: string;
  label: 'cover' | 'grounds' | 'surroundings' | 'space';
  caption?: string;
  urls: PhotoUrls;
}

/** Ordered photo list for the hero banner and full-screen gallery lightbox. */
export function collectBuildingPhotos(building: PublicBuildingPage): GalleryPhoto[] {
  const list: GalleryPhoto[] = [];
  if (building.photos.cover) {
    list.push({ id: building.photos.cover.id, label: 'cover', urls: building.photos.cover.urls });
  }
  for (const p of building.photos.grounds) {
    list.push({ id: p.id, label: 'grounds', urls: p.urls });
  }
  for (const p of building.photos.surroundings) {
    list.push({ id: p.id, label: 'surroundings', urls: p.urls });
  }
  for (const st of building.spaceTypes) {
    if (st.photo) {
      list.push({ id: `st-${st.id}`, label: 'space', caption: st.name, urls: st.photo });
    }
  }
  return list;
}

const priceFmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

/** Lowest vacant rent across the building's space types, preferring KES. */
export function startingRentLabel(spaceTypes: readonly PublicSpaceType[]): {
  currencyCode: string;
  amount: number;
} | null {
  const vacant = spaceTypes.filter((s) => !s.fullyLet);
  if (vacant.length === 0) return null;
  const kes = vacant.filter((s) => s.currency.code === 'KES');
  const pool = kes.length > 0 ? kes : vacant;
  const min = pool.reduce((best, cur) => (cur.rentAmount < best.rentAmount ? cur : best));
  return { currencyCode: min.currency.code, amount: min.rentAmount };
}

export function formatMoney(currencyCode: string, amount: number): string {
  return `${currencyCode} ${priceFmt.format(amount)}`;
}

export function formatDuration(seconds: number): string {
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem === 0 ? `${hours} hr` : `${hours} hr ${rem} min`;
}

export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

/** Pick up to three providers for Promoted, paid placements first, then distinct categories so it shows variety. */
export function selectPromotedProviders(
  allItems: readonly PublicServiceProvider[],
): PublicServiceProvider[] {
  const items = [...allItems.filter((p) => p.featured), ...allItems.filter((p) => !p.featured)];
  const picked: PublicServiceProvider[] = [];
  const seenCategories = new Set<string>();
  for (const item of items) {
    if (picked.length >= 3) break;
    if (!seenCategories.has(item.category.code)) {
      seenCategories.add(item.category.code);
      picked.push(item);
    }
  }
  for (const item of items) {
    if (picked.length >= 3) break;
    if (!picked.some((existing) => existing.id === item.id)) {
      picked.push(item);
    }
  }
  return picked;
}
