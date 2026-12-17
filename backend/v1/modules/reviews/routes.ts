import express, { type Router } from 'express';

/**
 * Release 2 foundation stub: an empty router, already mounted (v1/index.ts: /buildings/:id/reviews, /reviews/:id/reports, /admin/reviews). Owner: Agent P3. Replace the body with
 * the routes; keep the export names so v1/index.ts needs no edit. Paths are absolute (like the other
 * routers), so mounting is `router.use(...)` with no prefix.
 */
export function createReviewsRouter(): Router {
  return express.Router();
}

export default createReviewsRouter();
