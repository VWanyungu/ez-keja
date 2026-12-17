import express, { type Router } from 'express';

/**
 * Release 2 foundation stub: an empty router, already mounted (app.ts at /payments/mpesa/callback, OUTSIDE the api-v check; the route is POST /:secret). Owner: Agent P1. Replace the body with
 * the routes; keep the export names so v1/index.ts needs no edit. Paths are absolute (like the other
 * routers), so mounting is `router.use(...)` with no prefix.
 */
export function createPaymentsCallbackRouter(): Router {
  return express.Router();
}

export default createPaymentsCallbackRouter();
