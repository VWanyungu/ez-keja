// Mirrors backend/v1/modules/search/service.ts (BuildingCard, SearchPage).
import type { CardRating } from './review';
import type { Access } from './pass';

export interface PhotoUrls {
  thumb: string;
  medium: string;
  full: string;
}

export interface RentRange {
  currencyId: string;
  currencyCode: string;
  min: number;
  max: number;
}

export type ManagementType = 'agent' | 'landlord';
export type SearchSort = 'updated' | 'rent_asc' | 'rent_desc';

export interface BuildingCard {
  id: string;
  name: string;
  area: { id: string; name: string };
  location: { latitude: number; longitude: number };
  coverPhoto: PhotoUrls | null;
  /** One range per currency over the Vacant space types (a free viewer: over every live space type). */
  rent: { ranges: RentRange[] };
  management: { type: ManagementType; name: string | null; profileUserId: string | null };
  /** The lister's account and the building are separate indicators (FR-VER-005). */
  verification: { account: string; building: string };
  /** Published reviews; `average` is null under 3 of them. */
  rating: CardRating;
  /**
   * The three keys below are OMITTED (never null or false) for a viewer without `access.vacancies`, so a missing key
   * means "locked", not "none". Read them only after checking `in` or `access`.
   */
  hasVacancy?: boolean;
  /** ISO-8601 with microseconds, or null. */
  latestUpdate?: string | null;
  outdated?: boolean;
  /** Only on the cards of `SearchPage.featured`. */
  label?: 'featured';
}

export interface SearchPage {
  items: BuildingCard[];
  /** Page 1 only: paid placements, built like `items` for the same viewer; never part of the order, total or cursors. */
  featured: BuildingCard[];
  nextCursor: string | null;
  total: number;
  access: Access;
}

/** What the search screens let a visitor pick. Kept in the URL, so a search can be shared. */
export interface SearchFilters {
  /** Free text, matched against the building name and its area name. */
  q?: string;
  areaId?: string;
  categoryId?: string;
  /** In KES, the platform's default currency. */
  maxRent?: number;
  management?: ManagementType;
  verifiedOnly?: boolean;
  /** Only `false` is ever set (an entitled viewer asks for fully let buildings too); the API refuses `true` from a free viewer. */
  vacantOnly?: false;
  sort?: SearchSort;
}
