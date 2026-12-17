import express, { type RequestHandler, type Router } from 'express';
import { created, ok } from '../../lib/respond.js';
import { optionalSession } from '../../middlewares/auth.js';
import { attachViewer, viewerOf } from '../../middlewares/viewer.js';
import { parseUuidParam } from '../files/schemas.js';
import { parseContactEventBody, parsePublicServicesQuery } from './schemas.js';
import { getPublicBuilding, getPublicSpaceType, listPublicServices, recordContactEvent } from './service.js';

export interface PublicPagesRouterDeps {
  optionalAuth?: RequestHandler;
  viewer?: RequestHandler;
  getPublicBuilding?: typeof getPublicBuilding;
  getPublicSpaceType?: typeof getPublicSpaceType;
  listPublicServices?: typeof listPublicServices;
  recordContactEvent?: typeof recordContactEvent;
}

/**
 * The public building and space-type pages (FR-SRC-007, FR-SRC-008) and tap-to-call events
 * (FR-ENQ-004). Open to Guests; the phone number needs a session (BR-009), and with PASS_REQUIRED on, vacancy facts and contact need a pass (design 01 section 6). A building that is not
 * on display answers 404 (unknown, draft, pending) or 410 `BUILDING_UNAVAILABLE` (was public).
 */
export function createPublicPagesRouter(deps: PublicPagesRouterDeps = {}): Router {
  const router = express.Router();
  const session = deps.optionalAuth ?? optionalSession();
  const viewerMw = deps.viewer ?? attachViewer();
  const auth: RequestHandler[] = [session, viewerMw];
  const buildingFn = deps.getPublicBuilding ?? getPublicBuilding;
  const spaceTypeFn = deps.getPublicSpaceType ?? getPublicSpaceType;
  const servicesFn = deps.listPublicServices ?? listPublicServices;
  const contactEventFn = deps.recordContactEvent ?? recordContactEvent;

  router.get('/services', ...auth, async (req, res) => {
    ok(res, await servicesFn(parsePublicServicesQuery(req.query)), 'Services');
  });

  router.get('/buildings/:buildingId/public', ...auth, async (req, res) => {
    const buildingId = parseUuidParam(req.params.buildingId, 'buildingId');
    ok(res, await buildingFn(viewerOf(req), buildingId), 'Building');
  });

  router.get('/space-types/:spaceTypeId/public', ...auth, async (req, res) => {
    const spaceTypeId = parseUuidParam(req.params.spaceTypeId, 'spaceTypeId');
    ok(res, await spaceTypeFn(viewerOf(req), spaceTypeId), 'Space type');
  });

  router.post('/buildings/:buildingId/contact-events', ...auth, async (req, res) => {
    const buildingId = parseUuidParam(req.params.buildingId, 'buildingId');
    const input = parseContactEventBody(req.body);
    await contactEventFn(viewerOf(req), buildingId, input);
    created(res, null, 'Contact event recorded');
  });

  return router;
}

export default createPublicPagesRouter();
