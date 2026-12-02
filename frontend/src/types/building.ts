import type { ManagementType, PhotoUrls } from './search';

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
  rentOnInterest: boolean;
  rentAmount: number | null;
  depositAmount: number;
  vacantCount: number;
  fullyLet: boolean;
  lastConfirmedAt: string;
  confirmedDaysAgo: number | null;
  outdated: boolean;
  photo: PhotoUrls | null;
}

/** `GET /space-types/:id/public`: one space type with its own photos, plus the building it sits in. */
export interface PublicSpaceTypePage extends Omit<PublicSpaceType, 'photo'> {
  building: { id: string; name: string; area: { id: string; name: string } };
  photos: PublicPhoto[];
  management: { type: ManagementType; name: string | null; profileUserId: string | null };
  verification: { account: string; building: string };
  /** Null when Fully let: no contact actions. */
  contact: PublicContact | null;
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
  latestUpdate: string | null;
  outdated: boolean;
  spaceTypes: PublicSpaceType[];
  contact: PublicContact | null;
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
