import express, { type Router } from 'express';

/**
 * Release 2 foundation stub: an empty router, already mounted (v1/index.ts: /caretaker/vacancy-reports, /agent/vacancy-reports, reward consent). Owner: Agent P2. Replace the body with
 * the routes; keep the export names so v1/index.ts needs no edit. Paths are absolute (like the other
 * routers), so mounting is `router.use(...)` with no prefix.
 */
export function createVacancyReportsRouter(): Router {
  return express.Router();
}

export default createVacancyReportsRouter();
