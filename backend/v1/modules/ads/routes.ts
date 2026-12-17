import express, { type RequestHandler, type Router } from 'express';
import { sendCsv, toCsv } from '../../lib/csv.js';
import { notFound } from '../../lib/http-error.js';
import { created, ok } from '../../lib/respond.js';
import { requireRole, requireSession, type AuthContext } from '../../middlewares/auth.js';
import { getMaxUploadBytes, parseUploadFilename, parseUuidParam, PHOTO_MIME_TYPES, validateUpload } from '../files/schemas.js';
import { clickBanner, serveBanner } from './banners.js';
import { recordFeaturedEvent } from './featured.js';
import { uploadAdImage } from './images.js';
import { adReport, nairobiToday } from './metrics.js';
import {
  AD_ACTIONS,
  parseActionBody,
  parseAdEventBody,
  parseAdListQuery,
  parseBannerQuery,
  parseCampaignFields,
  parsePlacementFields,
  parseProviderFields,
  parseReportQuery,
  parseSlotPatch,
} from './schemas.js';
import * as service from './service.js';

export interface AdsRouterDeps {
  requireAuth?: RequestHandler;
  requireAdmin?: RequestHandler;
}

const noStore: RequestHandler = (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
};

/**
 * Banners, featured placements and their metrics (BR-024..BR-026). Public: GET /ads/banners, GET /ads/banners/:id/click,
 * POST /ads/events (moderate IP rate limit). Admin: /admin/ads/*. Every admin write is audited in the service.
 */
export function createAdsRouter(deps: AdsRouterDeps = {}): Router {
  const router = express.Router();
  const auth = deps.requireAuth ?? requireSession();
  const adminOnly = deps.requireAdmin ?? requireRole('admin');
  const maxBytes = getMaxUploadBytes();

  router.get('/ads/banners', noStore, async (req, res) => {
    const q = parseBannerQuery(req.query);
    ok(res, { banner: await serveBanner(q.slot, q.language) }, 'Banner');
  });
  router.get('/ads/banners/:bannerId/click', noStore, async (req, res) => {
    const target = await clickBanner(parseUuidParam(req.params.bannerId, 'bannerId'));
    res.set('Referrer-Policy', 'no-referrer');
    res.redirect(302, target);
  });
  router.post('/ads/events', noStore, async (req, res) => {
    const e = parseAdEventBody(req.body);
    if (!(await recordFeaturedEvent(e.type, e.id, e.kind))) throw notFound('Nothing is featured there.', { code: 'AD_NOT_FOUND' });
    res.status(204).end();
  });

  const admin = [auth, adminOnly];
  router.get('/admin/ads/slots', ...admin, async (_req, res) => {
    ok(res, await service.listSlots(), 'Banner slots');
  });
  router.patch('/admin/ads/slots/:id', ...admin, async (req, res) => {
    ok(res, await service.patchSlot(req.auth!, parseUuidParam(req.params.id, 'id'), parseSlotPatch(req.body)), 'Slot updated');
  });
  router.post('/admin/ads/images', ...admin, express.raw({ type: [...PHOTO_MIME_TYPES], limit: maxBytes }), async (req, res) => {
    const file = validateUpload(req.body, req.headers['content-type'], PHOTO_MIME_TYPES, maxBytes, parseUploadFilename(req.headers['x-file-name'], 'banner'));
    created(res, await uploadAdImage(req.auth!, file), 'Image uploaded');
  });

  const report = async (req: express.Request) => adReport(parseReportQuery(req.query, await nairobiToday()));
  router.get('/admin/ads/report', ...admin, async (req, res) => {
    ok(res, await report(req), 'Ad report');
  });
  router.get('/admin/ads/report.csv', ...admin, async (req, res) => {
    const r = await report(req);
    sendCsv(res, `ads-${r.type}-${r.from}-${r.to}.csv`, toCsv(['id', 'name', 'status', 'impressions', 'clicks', 'phone_taps', 'ctr_percent'], r.rows.map((x) => [x.id, x.name, x.status, x.impressions, x.clicks, x.phoneTaps, x.ctrPercent])));
  });

  const kinds = {
    campaigns: { list: service.listCampaigns, create: (a: AuthContext, b: unknown) => service.createCampaign(a, parseCampaignFields(b, true)), patch: (a: AuthContext, id: string, b: unknown) => service.patchCampaign(a, id, parseCampaignFields(b, false)) },
    placements: { list: service.listPlacements, create: (a: AuthContext, b: unknown) => service.createPlacement(a, parsePlacementFields(b, true)), patch: (a: AuthContext, id: string, b: unknown) => service.patchPlacement(a, id, parsePlacementFields(b, false)) },
    providers: { list: service.listProviders, create: (a: AuthContext, b: unknown) => service.createProvider(a, parseProviderFields(b, true)), patch: (a: AuthContext, id: string, b: unknown) => service.patchProvider(a, id, parseProviderFields(b, false)) },
  } as const;
  for (const [kind, h] of Object.entries(kinds) as Array<[keyof typeof kinds, (typeof kinds)[keyof typeof kinds]]>) {
    router.get(`/admin/ads/${kind}`, ...admin, async (req, res) => {
      ok(res, await h.list(parseAdListQuery(req.query)), 'Ads');
    });
    router.post(`/admin/ads/${kind}`, ...admin, async (req, res) => {
      created(res, await h.create(req.auth!, req.body), 'Created');
    });
    router.patch(`/admin/ads/${kind}/:id`, ...admin, async (req, res) => {
      ok(res, await h.patch(req.auth!, parseUuidParam(req.params.id, 'id'), req.body), 'Updated');
    });
    for (const action of AD_ACTIONS) {
      router.post(`/admin/ads/${kind}/:id/${action}`, ...admin, async (req, res) => {
        const { reason } = parseActionBody(req.body, action);
        ok(res, await service.changeAdStatus(req.auth!, kind, parseUuidParam(req.params.id, 'id'), action, reason), 'Status changed');
      });
    }
  }
  return router;
}

export default createAdsRouter();
