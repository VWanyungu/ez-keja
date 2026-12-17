import express, { type RequestHandler, type Router } from 'express';
import { created, ok } from '../../lib/respond.js';
import { requireSession } from '../../middlewares/auth.js';
import { parseUuidParam } from '../files/schemas.js';
import { parseCreateAlertBody, parsePatchAlertBody, parseUnsubscribeBody } from './schemas.js';
import * as service from './service.js';

export interface AlertsRouterDeps {
  requireAuth?: RequestHandler;
  service?: typeof service;
}

/** Vacancy alerts (BR12). `/alerts/unsubscribe` is public (the e-mail footer link) and strictly rate limited. */
export function createAlertsRouter(deps: AlertsRouterDeps = {}): Router {
  const router = express.Router();
  const auth = deps.requireAuth ?? requireSession();
  const svc = deps.service ?? service;

  router.post('/alerts/unsubscribe', async (req, res) => {
    ok(res, await svc.unsubscribe(parseUnsubscribeBody(req.body)), 'Alert switched off');
  });
  router.post('/alerts', auth, async (req, res) => {
    created(res, await svc.createAlert(req.auth!, parseCreateAlertBody(req.body)), 'Alert created');
  });
  router.get('/alerts', auth, async (req, res) => {
    ok(res, await svc.listAlerts(req.auth!), 'Alerts');
  });
  router.patch('/alerts/:id', auth, async (req, res) => {
    ok(res, await svc.patchAlert(req.auth!, parseUuidParam(req.params.id, 'id'), parsePatchAlertBody(req.body)), 'Alert updated');
  });
  router.delete('/alerts/:id', auth, async (req, res) => {
    ok(res, await svc.deleteAlert(req.auth!, parseUuidParam(req.params.id, 'id')), 'Alert deleted');
  });
  return router;
}

export default createAlertsRouter();
