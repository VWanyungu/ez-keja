import express, { type RequestHandler, type Router } from 'express';
import { created, ok, respond } from '../../lib/respond.js';
import { requireRole, requireSession } from '../../middlewares/auth.js';
import { parseUuidParam } from '../files/schemas.js';
import { parseGrantBody, parseListPassesQuery, parsePurchaseBody, parseRevokeBody } from './schemas.js';
import { getMyPass, grantPass, listPasses, purchasePass, revokePass } from './service.js';

export interface PassesRouterDeps {
  requireAuth?: RequestHandler;
}

/** `/me/pass`, `/passes/purchase` (any logged-in user) and `/admin/passes*` (the /admin router has already checked the Admin role). */
export function createPassesRouter(deps: PassesRouterDeps = {}): Router {
  const router = express.Router();
  const auth = deps.requireAuth ?? requireSession();
  const admin = requireRole('admin');

  router.get('/me/pass', auth, async (req, res) => {
    ok(res, await getMyPass(req.auth!.user.id), 'Pass');
  });

  router.post('/passes/purchase', auth, async (req, res) => {
    const { msisdn } = parsePurchaseBody(req.body);
    respond(res, 202, 'success', await purchasePass(req.auth!.user.id, msisdn), 'Check your phone to approve the payment');
  });

  router.get('/admin/passes', auth, admin, async (req, res) => {
    ok(res, await listPasses(parseListPassesQuery(req.query)), 'Passes');
  });

  router.post('/admin/passes', auth, admin, async (req, res) => {
    created(res, await grantPass(req.auth!.user.id, parseGrantBody(req.body)), 'Pass granted');
  });

  router.post('/admin/passes/:passId/revoke', auth, admin, async (req, res) => {
    await revokePass(req.auth!.user.id, parseUuidParam(req.params.passId, 'passId'), parseRevokeBody(req.body).reason);
    ok(res, null, 'Pass revoked');
  });

  return router;
}

export default createPassesRouter();
