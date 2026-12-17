import express, { type Router } from 'express';

/**
 * Release 2 foundation stub: an empty router, already mounted (v1/index.ts: /assisted-searches, /agent/assisted-*, /admin/assisted-*; gate each prefix with requireAssistedSearchEnabled() INSIDE the router, never at the mount). Owner: Agent P2. Replace the body with
 * the routes; keep the export names so v1/index.ts needs no edit. Paths are absolute (like the other
 * routers), so mounting is `router.use(...)` with no prefix.
 */
export function createAssistedSearchRouter(): Router {
  return express.Router();
}

export default createAssistedSearchRouter();
