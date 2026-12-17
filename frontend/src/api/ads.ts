import type {
  AdBase,
  AdCampaign,
  AdEntity,
  AdEventKind,
  AdEventType,
  AdImage,
  AdList,
  AdLifecycle,
  AdListFilters,
  AdPlacement,
  AdProvider,
  AdReport,
  AdReportQuery,
  AdSlot,
  Banner,
  BannerSlotCode,
} from '@/types/ads';
import type { Language } from '@/i18n/messages';
import { api } from './client';

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3012';

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

// ---- public ------------------------------------------------------------------------------------

/** One banner for the slot and language, or null when no campaign is eligible. Counts as an impression when served. */
export const getBanner = (slot: BannerSlotCode, language: Language) =>
  api<{ banner: Banner | null }>(`/ads/banners?slot=${slot}&language=${language}`).then((r) => r.banner);

/**
 * The click redirect: the server counts the click and answers 302 to the advertiser's https URL. A plain link cannot send the `api-v`
 * header, so this works only once the API serves this one path outside its version check (reported to the integrator).
 */
export const bannerClickUrl = (bannerId: string) => `${API_URL}/ads/banners/${bannerId}/click`;

/** A featured-card click or a provider phone tap. No user, cookie or address is stored on the server. */
export const sendAdEvent = (input: { kind: AdEventKind; type: AdEventType; id: string }) =>
  api<void>('/ads/events', { ...json('POST', input), keepalive: true });

// ---- admin -------------------------------------------------------------------------------------

type EntityOf = { campaigns: AdCampaign; placements: AdPlacement; providers: AdProvider };

export const listAds = <E extends AdEntity>(entity: E, filters: AdListFilters = {}) => {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value);
  query.set('limit', '200');
  return api<AdList<EntityOf[E]>>(`/admin/ads/${entity}?${query}`);
};

/** `input` holds the write fields of the entity (the API rejects unknown ones). */
export const createAd = <E extends AdEntity>(entity: E, input: Record<string, unknown>) =>
  api<EntityOf[E]>(`/admin/ads/${entity}`, json('POST', input));

export const updateAd = <E extends AdEntity>(entity: E, id: string, patch: Record<string, unknown>) =>
  api<EntityOf[E]>(`/admin/ads/${entity}/${id}`, json('PATCH', patch));

/** `reason` is mandatory for pause and end (FR-ADV-007). */
export const changeAdStatus = (entity: AdEntity, id: string, action: AdLifecycle, reason?: string) =>
  api<AdBase>(`/admin/ads/${entity}/${id}/${action}`, json('POST', reason ? { reason } : {}));

export const listAdSlots = () => api<AdSlot[]>('/admin/ads/slots');

export const updateAdSlot = (id: string, patch: { listPriceKes?: number; isActive?: boolean }) =>
  api<AdSlot>(`/admin/ads/slots/${id}`, json('PATCH', patch));

/** The raw image as the request body (no multipart); the server checks the type against the bytes. */
export const uploadAdImage = (file: File) =>
  api<AdImage>('/admin/ads/images', {
    method: 'POST',
    body: file,
    headers: { 'Content-Type': file.type, 'x-file-name': encodeURIComponent(file.name) },
  });

export const getAdReport = ({ type, id, from, to }: AdReportQuery) => {
  const query = new URLSearchParams({ type });
  if (id) query.set('id', id);
  if (from) query.set('from', from);
  if (to) query.set('to', to);
  return api<AdReport>(`/admin/ads/report?${query}`);
};
