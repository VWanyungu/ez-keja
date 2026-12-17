import type { RequestHandler } from 'express';
import { buildViewer, type Viewer } from '../lib/viewer.js';

declare module 'express-serve-static-core' {
  interface Request {
    viewer?: Viewer;
  }
}

/** Mount after `optionalSession()` / `requireSession()`: sets `req.viewer`. `auth.ts` is untouched. */
export const attachViewer =
  (): RequestHandler =>
  async (req, _res, next) => {
    try {
      req.viewer = await buildViewer(req.auth);
      next();
    } catch (err) {
      next(err);
    }
  };

/** Handlers read the viewer through this, so a router without the middleware (a test) still gets a Guest. */
export const viewerOf = (req: { viewer?: Viewer }): Viewer => {
  if (!req.viewer) throw new Error('attachViewer() must run before this handler');
  return req.viewer;
};
