import type { Access } from './pass';
import type { ReviewSummary } from './review';
import type { ManagementType, PhotoUrls } from './search';
import type { VideoTour } from './videos';

export interface PublicPhoto {
  id: string;
  sortOrder: number;
  urls: PhotoUrls;
}

export interface PublicContact {
  displayName: string;
  phone: string | null;
  phoneRequiresLogin: boolean;
}

export interface PublicSpaceType {
  id: string;
  name: string;
  category: { id: string; code: string; nameEn: string; nameSw: string };
  sizeSqm: number | null;
  currency: { id: string; code: string };
  rentAmount: number;
  depositAmount: number;
  /** The five vacancy keys below are OMITTED for a viewer without `access.vacancies`; a missing key means "locked". */
  vacantCount?: number;
  fullyLet?: boolean;
  lastConfirmedAt?: string;
  confirmedDaysAgo?: number | null;
  outdated?: boolean;
  photo: PhotoUrls | null;
}

/** `GET /space-types/:id/public`: one space type with its own photos, plus the building it sits in. */
export interface PublicSpaceTypePage extends Omit<PublicSpaceType, 'photo'> {
  building: { id: string; name: string; area: { id: string; name: string } };
  photos: PublicPhoto[];
  management: { type: ManagementType; name: string | null; profileUserId: string | null };
  verification: { account: string; building: string };
  /** Null when Fully let (no contact actions) and when `access.contact` is false. */
  contact: PublicContact | null;
  /** This unit's tours and the whole-building ones; free for everyone. */
  videos: VideoTour[];
  access: Access;
}

export interface PublicBuildingPage {
  id: string;
  name: string;
  area: { id: string; name: string };
  location: { latitude: number; longitude: number };
  description: string | null;
  photos: {
    cover: PublicPhoto | null;
    grounds: PublicPhoto[];
    surroundings: PublicPhoto[];
  };
  management: { type: ManagementType; name: string | null; profileUserId: string | null };
  verification: { account: string; building: string };
  /** Omitted without `access.vacancies`. */
  latestUpdate?: string | null;
  outdated?: boolean;
  spaceTypes: PublicSpaceType[];
  /** Null without `access.contact`; with it, `phone` is still null for a guest (`phoneRequiresLogin`). */
  contact: PublicContact | null;
  rating: ReviewSummary;
  videos: VideoTour[];
  access: Access;
}

export type CommuteMode = 'driving' | 'transit' | 'walking';
export type CommuteWhen = 'now' | 'depart' | 'arrive';

export type CommuteModeResult =
  | { available: false }
  | {
      available: true;
      durationSeconds: number;
      distanceMeters: number;
      polyline: string;
      timeBasis: 'now' | 'depart' | 'arrive' | null;
    };

export type CommuteResponse =
  | { available: false; notice: string; destinationFound?: false }
  | {
      available: true;
      destination: { label: string; lat: number; lng: number };
      departure: { basis: CommuteWhen; at: string | null };
      modes: Partial<Record<CommuteMode, CommuteModeResult>>;
    };

export interface PublicServiceProvider {
  id: string;
  name: string;
  contactName: string | null;
  description: string | null;
  email: string | null;
  phone: string;
  websiteUrl: string | null;
  logo: PhotoUrls | null;
  languages: Array<'en' | 'sw'>;
  category: { id: string; code: string; nameEn: string; nameSw: string };
  /** A paid placement: shown first in its category with the "Featured" label. */
  featured: boolean;
  label: 'featured' | null;
}

export interface PublicServiceCategorySummary {
  id: string;
  code: string;
  nameEn: string;
  nameSw: string;
  count: number;
}

export interface PublicServicesResponse {
  items: PublicServiceProvider[];
  categories: PublicServiceCategorySummary[];
}
