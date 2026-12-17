import { describe, expect, it } from 'bun:test';
import { orderFeaturedProviders } from './featured.js';
import { ctr } from './metrics.js';
import { parseActionBody, parseAdEventBody, parseBannerQuery, parseCampaignFields, parseDate, parsePlacementFields, parseProviderFields, parseReportQuery } from './schemas.js';

const id = (n: number) => `019363c8-1234-7000-8000-${String(n).padStart(12, '0')}`;

describe('featured providers on the services page', () => {
  const providers = [1, 2, 3, 4, 5, 6].map((n) => ({ id: id(n), category: n <= 3 ? 'plumbers' : 'movers' }));
  const featured = new Set([id(2), id(3), id(5)]);

  it('puts featured first inside each category, labels them, and leaves the free listing unlabelled', () => {
    const out = orderFeaturedProviders(providers, featured, (p) => p.category, '2026-12-17');
    expect(out.map((p) => p.category)).toEqual(['plumbers', 'plumbers', 'plumbers', 'movers', 'movers', 'movers']); // category order untouched
    expect(out.slice(0, 2).every((p) => p.featured && p.label === 'featured')).toBe(true);
    expect(out[2]).toMatchObject({ id: id(1), featured: false, label: null });
    expect(out[3]).toMatchObject({ id: id(5), featured: true });
    expect(out.slice(4).map((p) => p.id)).toEqual([id(4), id(6)]); // the free ones keep their order
  });

  it('rotates the featured by date and is stable within a day', () => {
    const order = (d: string) => orderFeaturedProviders(providers, featured, (p) => p.category, d).slice(0, 2).map((p) => p.id).join();
    expect(order('2026-12-17')).toBe(order('2026-12-17'));
    const seen = new Set(['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'].map(order));
    expect(seen.size).toBeGreaterThan(1);
  });

  it('adds nothing when nothing is featured', () => {
    const out = orderFeaturedProviders(providers, new Set(), (p) => p.category, '2026-12-17');
    expect(out.map((p) => p.id)).toEqual(providers.map((p) => p.id));
    expect(out.every((p) => !p.featured && p.label === null)).toBe(true);
  });
});

describe('ad schemas', () => {
  it('accepts a real calendar date only', () => {
    expect(parseDate('2026-12-31', 'd')).toBe('2026-12-31');
    for (const bad of ['2026-02-30', '2026-13-01', '31-12-2026', '', 5, null]) expect(() => parseDate(bad, 'd')).toThrow();
  });

  it('campaigns: https only, window order, required fields on create', () => {
    expect(parseCampaignFields({ slotId: id(1), advertiserName: ' Acme ', destinationUrl: 'https://acme.example/x', startsOn: '2026-12-20', endsOn: '2026-12-30' }, true)).toMatchObject({ advertiserName: 'Acme' });
    expect(() => parseCampaignFields({ slotId: id(1), advertiserName: 'A', destinationUrl: 'http://acme.example' }, true)).toThrow();
    expect(() => parseCampaignFields({ slotId: id(1), advertiserName: 'A', destinationUrl: 'javascript:alert(1)' }, true)).toThrow();
    expect(() => parseCampaignFields({ advertiserName: 'A' }, true)).toThrow();
    expect(() => parseCampaignFields({ startsOn: '2026-12-30', endsOn: '2026-12-20' }, false)).toThrow();
    expect(() => parseCampaignFields({ monthlyPriceKes: -1 }, false)).toThrow();
    expect(() => parseCampaignFields({ monthlyPriceKes: 10.5 }, false)).toThrow();
    expect(() => parseCampaignFields({ junk: 1 }, false)).toThrow();
  });

  it('placements: exactly one subject on create and none on edit', () => {
    expect(parsePlacementFields({ buildingId: id(1), areaId: id(2) }, true)).toEqual({ buildingId: id(1), areaId: id(2) });
    expect(() => parsePlacementFields({ buildingId: id(1), providerId: id(3), areaId: id(2) }, true)).toThrow();
    expect(() => parsePlacementFields({ areaId: id(2) }, true)).toThrow();
    expect(() => parsePlacementFields({ buildingId: id(1) }, false)).toThrow();
    expect(parsePlacementFields({ freeUntil: null, endsOn: '2027-01-31' }, false)).toEqual({ freeUntil: null, endsOn: '2027-01-31' });
  });

  it('providers: phone in E.164, languages en/sw, area list de-duplicated', () => {
    const ok = parseProviderFields({ name: 'Fix It', categoryId: id(1), phone: '+254712345678', languages: ['en', 'sw'], areaIds: [id(2), id(2), id(3)] }, true);
    expect(ok.areaIds).toEqual([id(2), id(3)]);
    expect(() => parseProviderFields({ name: 'x', categoryId: id(1), phone: '0712345678' }, true)).toThrow();
    expect(() => parseProviderFields({ languages: ['fr'] }, false)).toThrow();
    expect(() => parseProviderFields({ languages: [] }, false)).toThrow();
  });

  it('pause and end need a reason, activate and resume do not', () => {
    expect(() => parseActionBody({}, 'pause')).toThrow();
    expect(() => parseActionBody({ reason: '  ' }, 'end')).toThrow();
    expect(parseActionBody({ reason: 'Invoice unpaid' }, 'pause')).toEqual({ reason: 'Invoice unpaid' });
    expect(parseActionBody(undefined, 'activate')).toEqual({ reason: null });
  });

  it('public queries and events', () => {
    expect(parseBannerQuery({ slot: 'home_top' })).toEqual({ slot: 'home_top', language: 'en' });
    expect(() => parseBannerQuery({})).toThrow();
    expect(() => parseBannerQuery({ slot: 'home_top', language: 'fr' })).toThrow();
    expect(parseAdEventBody({ kind: 'click', type: 'featured_building', id: id(1) })).toMatchObject({ kind: 'click' });
    expect(() => parseAdEventBody({ kind: 'impression', type: 'featured_building', id: id(1) })).toThrow();
    expect(() => parseAdEventBody({ kind: 'click', type: 'banner', id: id(1) })).toThrow();
  });

  it('report range defaults to the last 30 days and is capped', () => {
    expect(parseReportQuery({ type: 'campaign' }, '2026-12-17')).toMatchObject({ from: '2026-11-18', to: '2026-12-17', id: null });
    expect(() => parseReportQuery({ type: 'campaign', from: '2025-01-01', to: '2026-12-17' }, '2026-12-17')).toThrow();
    expect(() => parseReportQuery({ type: 'campaign', from: '2026-12-18', to: '2026-12-17' }, '2026-12-17')).toThrow();
    expect(() => parseReportQuery({ type: 'building' }, '2026-12-17')).toThrow();
  });

  it('click-through rate is null without impressions', () => {
    expect(ctr(1, 0)).toBeNull();
    expect(ctr(1, 3)).toBe(33.33);
  });
});
