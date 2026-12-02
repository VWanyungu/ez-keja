import express, { type RequestHandler, type Router } from 'express';
import { ok } from '../../lib/respond.js';
import { optionalSession, requireRole, requireSession } from '../../middlewares/auth.js';
import { parseUuidParam } from '../files/schemas.js';
import { getLister, listAgents } from './service.js';

export interface ListersRouterDeps {
  optionalAuth?: RequestHandler;
  getLister?: typeof getLister;
  requireAuth?: RequestHandler;
  requireLister?: RequestHandler;
  listAgents?: typeof listAgents;
}

/** FR-ACC-004: public lister profile. The phone needs a session (BR-009). */
export function createListersRouter(deps: ListersRouterDeps = {}): Router {
  const router = express.Router();
  const auth = deps.optionalAuth ?? optionalSession();
  const listerFn = deps.getLister ?? getLister;
  const sessionAuth = deps.requireAuth ?? requireSession();
  const listers = deps.requireLister ?? requireRole('landlord', 'agent', 'admin');
  const agentsFn = deps.listAgents ?? listAgents;

  router.get('/listers/:userId', auth, async (req, res) => {
    const userId = parseUuidParam(req.params.userId, 'userId');
    ok(res, await listerFn(req.auth, userId), 'Lister');
  });

  /** The agents a lister can name as a building's manager. */
  router.get('/agents', sessionAuth, listers, async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    ok(res, await agentsFn(q || undefined), 'Agents');
  });

  return router;
}

export default createListersRouter();
