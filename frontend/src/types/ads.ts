// Contract: 03-engagement-advertising.md, sections 2.4, 3.4 and 4. The server sets the label of every paid item.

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
  billingReference: string | null;
  notes: string | null;
  /** The reason given when it was paused or ended. */
  statusReason: string | null;
  /** True when the run ends within 7 days. */
  endingSoon?: boolean;
}

export interface AdCampaign extends AdBase {
  slotId: string;
  advertiserName: string;
  imageUrl: string | null;
  destinationUrl: string | null;
  language: AdLanguage;
  monthlyPriceKes: number;
}

export interface AdPlacement extends AdBase {
  buildingId: string | null;
  providerId: string | null;
  /** The building's or provider's name, for the list. */
  subjectName: string | null;
  areaId: string;
  priceKesPerMonth: number;
  freeUntil: string | null;
}

export interface AdProvider extends AdBase {
  name: string;
  categoryId: string;
  description: string | null;
  phone: string;
  languages: Array<'en' | 'sw'>;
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

export interface AdListFilters {
  status?: AdStatus;
  area?: string;
  from?: string;
  to?: string;
}

export type AdLifecycle = 'activate' | 'pause' | 'resume' | 'end';

export interface AdImage {
  fileId: string;
  url: string;
}

export interface AdReportRow {
  date: string;
  impressions: number;
  clicks: number;
  phoneTaps: number;
}

export interface AdReport {
  rows: AdReportRow[];
  totals: { impressions: number; clicks: number; phoneTaps: number };
}

export interface AdReportQuery {
  type: 'campaign' | 'featured_building' | 'featured_provider' | 'provider';
  id?: string;
  from: string;
  to: string;
}

export type AdEventKind = 'click' | 'phone_tap';
export type AdEventType = 'featured_building' | 'featured_provider';
