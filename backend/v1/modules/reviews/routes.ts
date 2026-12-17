import express, { type RequestHandler, type Router } from 'express';
import { created, ok } from '../../lib/respond.js';
import { parseKeysetQuery } from '../../lib/keyset.js';
import { requireRole, requireSession } from '../../middlewares/auth.js';
import { parseUuidParam } from '../files/schemas.js';
import { parseAdminReviewsQuery, parseModerationBody, parseReviewReportBody, parseSaveReviewBody } from './schemas.js';
import * as service from './service.js';

export interface ReviewsRouterDeps {
  requireAuth?: RequestHandler;
  requireAdmin?: RequestHandler;
  service?: typeof service;
}

/** Ratings and reviews (BR13). Paths are absolute: /buildings/:id/reviews, /reviews/:id/reports, /admin/reviews. */
export function createReviewsRouter(deps: ReviewsRouterDeps = {}): Router {
  const router = express.Router();
  const auth = deps.requireAuth ?? requireSession();
  const adminOnly = deps.requireAdmin ?? requireRole('admin');
  const svc = deps.service ?? service;
  const id = (req: express.Request) => parseUuidParam(req.params.id, 'id');

  router.get('/buildings/:id/reviews', async (req, res) => {
    ok(res, await svc.listReviews(id(req), parseKeysetQuery(req.query)), 'Reviews');
  });
  router.get('/buildings/:id/reviews/eligibility', auth, async (req, res) => {
    ok(res, await svc.getEligibility(req.auth!, id(req)), 'Review eligibility');
  });
  router.put('/buildings/:id/reviews', auth, async (req, res) => {
    const result = await svc.saveReview(req.auth!, id(req), parseSaveReviewBody(req.body));
    if (result.created) created(res, result.review, 'Review saved');
    else ok(res, result.review, 'Review updated');
  });
  router.delete('/buildings/:id/reviews/mine', auth, async (req, res) => {
    ok(res, await svc.withdrawReview(req.auth!, id(req)), 'Review withdrawn');
  });
  router.post('/reviews/:id/reports', auth, async (req, res) => {
    const receipt = await svc.reportReview(req.auth!, id(req), parseReviewReportBody(req.body));
    if (receipt.duplicate) ok(res, receipt, 'You have already reported this; it counts once');
    else created(res, receipt, 'Report received');
  });
  router.get('/admin/reviews', auth, adminOnly, async (req, res) => {
    ok(res, await svc.listAdminReviews(req.auth!, parseAdminReviewsQuery(req.query)), 'Reviews');
  });
  for (const action of ['hide', 'restore'] as const) {
    router.post(`/admin/reviews/:id/${action}`, auth, adminOnly, async (req, res) => {
      ok(res, await svc.moderateReview(req.auth!, id(req), action, parseModerationBody(req.body).reason), `Review ${action === 'hide' ? 'hidden' : 'restored'}`);
    });
  }
  return router;
}

export default createReviewsRouter();
