import express, { type RequestHandler, type Router } from 'express';
import { created, ok } from '../../lib/respond.js';
import { requireSession } from '../../middlewares/auth.js';
import { parseUuidParam } from '../files/schemas.js';
import {
  parseBookingBody,
  parseCancelBody,
  parseCreateSessionBody,
  parsePatchSessionBody,
  parseRangeQuery,
  parseSettingsBody,
  parseWalkInBody,
} from './schemas.js';
import * as service from './service.js';

export interface ViewingQueueRouterDeps {
  requireAuth?: RequestHandler;
  service?: typeof service;
}

const ENTRY_ACTIONS: Array<{ path: string; action: service.QueueAction; message: string }> = [
  { path: 'arrive', action: 'arrive', message: 'Marked as arrived' },
  { path: 'call', action: 'call', message: 'Called' },
  { path: 'complete', action: 'complete', message: 'Viewing completed' },
  { path: 'no-show', action: 'no-show', message: 'Marked as a no-show' },
  { path: 'cancel', action: 'cancel', message: 'Removed from the queue' },
];

/**
 * Viewing sessions and the shared queue (design 03 section 4; mounted in v1/index.ts). Every route needs a login.
 * Pass gating (feature `viewing`) sits in the service so a maintainer of the building stays exempt.
 */
export function createViewingQueueRouter(deps: ViewingQueueRouterDeps = {}): Router {
  const router = express.Router();
  const auth = deps.requireAuth ?? requireSession();
  const svc = deps.service ?? service;
  const id = (req: express.Request, name = 'id') => parseUuidParam(req.params[name], name);

  router.post('/buildings/:id/viewing-sessions', auth, async (req, res) => {
    created(res, await svc.createSession(req.auth!, id(req), parseCreateSessionBody(req.body)), 'Viewing session created');
  });
  router.get('/buildings/:id/viewing-sessions', auth, async (req, res) => {
    ok(res, await svc.listSessions(req.auth!, id(req), parseRangeQuery(req.query)), 'Viewing sessions');
  });
  router.put('/buildings/:id/viewing-settings', auth, async (req, res) => {
    ok(res, await svc.setViewingPriority(req.auth!, id(req), parseSettingsBody(req.body)), 'Viewing settings saved');
  });

  router.patch('/viewing-sessions/:id', auth, async (req, res) => {
    ok(res, await svc.patchSession(req.auth!, id(req), parsePatchSessionBody(req.body)), 'Viewing session updated');
  });
  router.post('/viewing-sessions/:id/cancel', auth, async (req, res) => {
    ok(res, await svc.cancelSession(req.auth!, id(req), parseCancelBody(req.body)), 'Viewing session cancelled');
  });
  router.get('/viewing-sessions/:id/slots', auth, async (req, res) => {
    ok(res, await svc.listSlots(req.auth!, id(req)), 'Slots');
  });
  router.post('/viewing-sessions/:sessionId/bookings', auth, async (req, res) => {
    created(res, await svc.bookSlot(req.auth!, id(req, 'sessionId'), parseBookingBody(req.body)), 'Viewing booked');
  });
  router.get('/viewing-sessions/:id/queue', auth, async (req, res) => {
    ok(res, await svc.getSessionQueue(req.auth!, id(req)), 'Viewing queue');
  });
  router.post('/viewing-sessions/:id/walk-ins', auth, async (req, res) => {
    created(res, await svc.addWalkIn(req.auth!, id(req), parseWalkInBody(req.body)), 'Walk-in added');
  });
  router.post('/viewing-sessions/:id/call-next', auth, async (req, res) => {
    ok(res, await svc.callNext(req.auth!, id(req)), 'Next called');
  });
  router.get('/viewings/:id/queue-position', auth, async (req, res) => {
    ok(res, await svc.getQueuePosition(req.auth!, id(req)), 'Queue position');
  });
  for (const { path, action, message } of ENTRY_ACTIONS) {
    router.post(`/viewing-queue-entries/:id/${path}`, auth, async (req, res) => {
      ok(res, await svc.queueEntryAction(req.auth!, id(req), action), message);
    });
  }
  return router;
}

export default createViewingQueueRouter();
