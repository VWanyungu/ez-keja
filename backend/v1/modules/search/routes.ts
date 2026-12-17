import express, { type RequestHandler, type Router } from 'express';
import { ok } from '../../lib/respond.js';
import { optionalSession } from '../../middlewares/auth.js';
import { canSee } from '../../lib/viewer.js';
import { attachViewer, viewerOf } from '../../middlewares/viewer.js';
import { parseSearchQuery } from './schemas.js';
import { searchBuildings } from './service.js';

export interface SearchRouterDeps {
  optionalAuth?: RequestHandler;
  viewer?: RequestHandler;
  searchBuildings?: typeof searchBuildings;
}

/** Public search (FR-SRC-001 to FR-SRC-006): open to Guests, a bad token is still refused. Cards never carry a phone. A free viewer (PASS_REQUIRED on, no pass) gets the free mode: no vacancy data anywhere. */
export function createSearchRouter(deps: SearchRouterDeps = {}): Router {
  const router = express.Router();
  const auth = deps.optionalAuth ?? optionalSession();
  const viewerMw = deps.viewer ?? attachViewer();
  const searchFn = deps.searchBuildings ?? searchBuildings;

  router.get('/search/buildings', auth, viewerMw, async (req, res) => {
    const viewer = viewerOf(req);
    const entitled = await canSee(viewer, 'vacancies');
    ok(res, await searchFn(parseSearchQuery(req.query, { entitled, loggedIn: viewer.loggedIn }), viewer), 'Search results');
  });

  return router;
}

export default createSearchRouter();
