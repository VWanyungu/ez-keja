// Mirrors backend/v1/modules/ads (service.ts views, schemas.ts, metrics.ts). The server sets the label of every paid item.

/** Every paid item carries one; the UI maps it to English or Kiswahili text and refuses to show a paid item without it. */
export type PaidLabel = 'featured' | 'sponsored';

export type BannerSlotCode = 'home_top' | 'search_inline' | 'building_detail';

export interface Banner {
  id: string;
  label: 'sponsored';
  image: string;
  width: number;
  height: number;
  alt: string;
}

export type AdStatus = 'draft' | 'active' | 'paused' | 'ended';
export type AdLanguage = 'any' | 'en' | 'sw';
export type AdEntity = 'campaigns' | 'placements' | 'providers';

export interface AdBase {
  id: string;
  status: AdStatus;
  startsOn: string | null;
  endsOn: string | null;
  createdAt: string;
}

/** Campaigns and placements carry the offline billing fields; providers do not. */
export interface AdBilling {
  billingReference: string | null;
  notes: string | null;
  /** The reason given when it was paused or ended. */
  statusReason: string | null;
}

export interface AdCampaign extends AdBase, AdBilling {
  slotId: string;
  slotCode: BannerSlotCode;
  advertiserName: string;
  imageFileId: string | null;
  imageUrl: string | null;
  destinationUrl: string | null;
  language: AdLanguage;
  monthlyPriceKes: number;
}

export interface AdPlacement extends AdBase, AdBilling {
  buildingId: string | null;
  buildingName: string | null;
  providerId: string | null;
  providerName: string | null;
  areaId: string;
  areaName: string;
  priceKesPerMonth: number;
  freeUntil: string | null;
}

export interface AdProvider extends AdBase {
  name: string;
  categoryId: string;
  description: string | null;
  phone: string;
  languages: Array<'en' | 'sw'>;
  /** Add-only: the API cannot remove an area from a provider. */
  areaIds: string[];
}

export interface AdSlot {
  id: string;
  code: BannerSlotCode;
  name: string;
  widthPx: number;
  heightPx: number;
  listPriceKes: number;
  isActive: boolean;
}

/** Lists are capped at 200 newest-first rows, not paged. */
export interface AdList<T> {
  items: T[];
}

export interface AdListFilters {
  status?: AdStatus;
  area?: string;
}

export type AdLifecycle = 'activate' | 'pause' | 'resume' | 'end';

export interface AdImage {
  fileId: string;
  url: string;
  widthPx: number | null;
  heightPx: number | null;
}

export type AdReportType = 'campaign' | 'placement' | 'provider';

export interface AdReportRow {
  id: string;
  name: string;
  status: string;
  impressions: number;
  clicks: number;
  phoneTaps: number;
  /** Clicks per impression as a percent with two decimals; null when nothing was shown. */
  ctrPercent: number | null;
}

export interface AdReport {
  type: AdReportType;
  from: string;
  to: string;
  rows: AdReportRow[];
  totals: { impressions: number; clicks: number; phoneTaps: number };
}

export interface AdReportQuery {
  type: AdReportType;
  /** One subject; left out for every subject of the type. */
  id?: string;
  from?: string;
  to?: string;
}

export type AdEventKind = 'click' | 'phone_tap';
export type AdEventType = 'featured_building' | 'featured_provider';
