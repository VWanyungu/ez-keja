import express, { type RequestHandler, type Router } from 'express';
import { requireAgentType } from '../../lib/agent-guard.js';
import { created, ok } from '../../lib/respond.js';
import { requireRole, requireSession } from '../../middlewares/auth.js';
import { PHOTO_MIME_TYPES, getMaxUploadBytes, parseUploadFilename, parseUuidParam, validateUpload } from '../files/schemas.js';
import { parseListVisitsQuery, parseReasonBody, parseSpotCheckBody, parseVisitAgentBody, parseVisitBody } from './schemas.js';
import { uploadVisitPhoto } from './photo.js';
import * as svc from './service.js';

export interface VisitsRouterDeps {
  requireAuth?: RequestHandler;
  maxUploadBytes?: number;
  uploadVisitPhoto?: typeof uploadVisitPhoto;
}

/**
 * Weekly verification visits (design 02 sections 4 and 5). Not behind ASSISTED_SEARCH_ENABLED. The photo is a raw request
 * body like every other upload (type from Content-Type, checked against the bytes), auth first so an anonymous caller
 * never makes us buffer a file.
 */
export function createVisitsRouter(deps: VisitsRouterDeps = {}): Router {
  const router = express.Router();
  const auth = deps.requireAuth ?? requireSession();
  const agentOnly = requireAgentType('agent');
  const adminOnly = requireRole('admin');
  const maxBytes = deps.maxUploadBytes ?? getMaxUploadBytes();
  const upload = deps.uploadVisitPhoto ?? uploadVisitPhoto;
  const photoBody = express.raw({ type: [...PHOTO_MIME_TYPES], limit: maxBytes });

  router.post('/visits/photos', auth, agentOnly, photoBody, async (req, res) => {
    const file = validateUpload(req.body, req.headers['content-type'], PHOTO_MIME_TYPES, maxBytes, parseUploadFilename(req.headers['x-file-name'], 'visit'));
    created(res, await upload(req.auth!, file), 'Photo uploaded');
  });
  router.post('/buildings/:buildingId/visits', auth, agentOnly, async (req, res) =>
    created(res, await svc.recordVisit(req.auth!, parseUuidParam(req.params.buildingId, 'buildingId'), parseVisitBody(req.body)), 'Visit recorded'));
  router.get('/agent/visits/due', auth, agentOnly, async (req, res) => ok(res, await svc.dueVisits(req.auth!), 'Visits due'));
  router.get('/agent/visits', auth, agentOnly, async (req, res) => ok(res, await svc.myVisits(req.auth!, parseListVisitsQuery(req.query)), 'Your visits'));

  router.get('/admin/visits/coverage', auth, adminOnly, async (_req, res) => ok(res, await svc.coverage(), 'Visit coverage'));
  router.get('/admin/visits/spot-check-sample', auth, adminOnly, async (_req, res) => ok(res, await svc.spotCheckSample(), 'Spot check sample'));
  router.get('/admin/visits', auth, adminOnly, async (req, res) => ok(res, await svc.adminListVisits(parseListVisitsQuery(req.query)), 'Visits'));
  router.post('/admin/visits/:id/reject', auth, adminOnly, async (req, res) => ok(res, await svc.rejectVisit(req.auth!, parseUuidParam(req.params.id, 'id'), parseReasonBody(req.body)), 'Visit rejected'));
  router.post('/admin/visits/:id/spot-check', auth, adminOnly, async (req, res) => ok(res, await svc.spotCheck(req.auth!, parseUuidParam(req.params.id, 'id'), parseSpotCheckBody(req.body)), 'Spot check recorded'));
  router.put('/admin/buildings/:id/visit-agent', auth, adminOnly, async (req, res) => ok(res, await svc.setVisitAgent(req.auth!, parseUuidParam(req.params.id, 'id'), parseVisitAgentBody(req.body).agentId), 'Visit agent saved'));

  return router;
}

export default createVisitsRouter();
