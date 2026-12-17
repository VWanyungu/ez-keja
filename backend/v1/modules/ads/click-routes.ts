import express, { type Router } from 'express';
import { parseUuidParam } from '../files/schemas.js';
import { clickBanner } from './banners.js';

/**
 * `GET /ads/banners/:bannerId/click`, mounted in app.ts OUTSIDE the api-v check: a plain link cannot send the
 * header. The click is counted, then the caller is redirected to the stored https address.
 */
export function createBannerClickRouter(): Router {
  const router = express.Router();
  router.get('/:bannerId/click', async (req, res) => {
    const target = await clickBanner(parseUuidParam(req.params.bannerId, 'bannerId'));
    res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
    res.redirect(302, target);
  });
  return router;
}
