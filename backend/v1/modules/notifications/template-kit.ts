import type { LanguageCode } from '../../middlewares/auth.js';

/**
 * Shared pieces for notification templates. Release 2 areas write their templates in their OWN file
 * (templates-payments.ts, templates-assisted.ts, templates-engagement.ts, templates-storage.ts) with
 * these helpers; templates.ts only merges the maps. See Documentation/architecture/release2/00-reconciliation.md.
 */
export type Payload = Record<string, unknown>;
export interface RenderedNotification {
  title: string;
  body: string;
}

export type Lang = LanguageCode;
export type Template = (p: Payload, lang: Lang) => RenderedNotification;

export const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);

export const building = (p: Payload, lang: Lang): string => str(p.buildingName) ?? (lang === 'sw' ? 'jengo' : 'a building');
export const spaceType = (p: Payload, lang: Lang): string => str(p.spaceTypeName) ?? (lang === 'sw' ? 'nafasi' : 'a space');
/** "Space at Building" / "Nafasi katika Building". */
export const where = (p: Payload, lang: Lang): string =>
  lang === 'sw' ? `${spaceType(p, lang)} katika ${building(p, lang)}` : `${spaceType(p, lang)} at ${building(p, lang)}`;
export const reasonLine = (p: Payload, lang: Lang): string => {
  const reason = str(p.reason);
  return reason ? (lang === 'sw' ? ` Sababu: ${reason}` : ` Reason: ${reason}`) : '';
};

/** Kenya has no daylight saving, so a fixed +3 h is exact: "2026-12-01 10:00 (EAT)". */
export function formatEat(iso: unknown): string | null {
  const ms = typeof iso === 'string' ? Date.parse(iso) : Number.NaN;
  if (!Number.isFinite(ms)) return null;
  return `${new Date(ms + 3 * 3_600_000).toISOString().slice(0, 16).replace('T', ' ')} (EAT)`;
}


/**
 * Event code ranges per owner. A template map may only define codes inside its own range
 * (enforced by templates-registry.test.ts), so two areas can never claim the same code.
 */
export const EVENT_CODE_RANGES = {
  release1: [1, 19],
  payments: [20, 29],
  assisted: [30, 49],
  engagement: [50, 69],
  storage: [70, 79],
  spare: [80, 99],
} as const;
