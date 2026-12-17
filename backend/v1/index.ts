import express from 'express';
import adminRoutes from './modules/admin/routes.js';
import adsRoutes from './modules/ads/routes.js';
import alertsRoutes from './modules/alerts/routes.js';
import assistedSearchRoutes from './modules/assisted-search/routes.js';
import earningsRoutes from './modules/earnings/routes.js';
import passesRoutes from './modules/passes/routes.js';
import paymentsRoutes from './modules/payments/routes.js';
import reviewsRoutes from './modules/reviews/routes.js';
import vacancyReportsRoutes from './modules/vacancy-reports/routes.js';
import videosRoutes from './modules/videos/routes.js';
import viewingQueueRoutes from './modules/viewing-queue/routes.js';
import visitsRoutes from './modules/visits/routes.js';
import authRoutes from './modules/auth/routes.js';
import availabilityRoutes from './modules/availability/routes.js';
import buildingsRoutes from './modules/buildings/routes.js';
import dataRequestsRoutes from './modules/data-requests/routes.js';
import commuteRoutes from './modules/commute/routes.js';
import filesRoutes from './modules/files/routes.js';
import auditRoutes from './modules/audit/routes.js';
import metricsRoutes from './modules/metrics/routes.js';
import moderationRoutes from './modules/moderation/routes.js';
import notificationsRoutes from './modules/notifications/routes.js';
import userAdminRoutes from './modules/user-admin/routes.js';
import reportsRoutes from './modules/reports/routes.js';
import viewingsRoutes from './modules/viewings/routes.js';
import followUpsRoutes from './modules/follow-ups/routes.js';
import healthRoutes from './modules/health/routes.js';
import listersRoutes from './modules/listers/routes.js';
import meRoutes from './modules/me/routes.js';
import publicPagesRoutes from './modules/public-pages/routes.js';
import {
  areasPublicRoutes,
  categoriesPublicRoutes,
  currenciesPublicRoutes,
  serviceCategoriesPublicRoutes,
} from './modules/reference/routes.js';
import searchRoutes from './modules/search/routes.js';
import spaceTypesRoutes from './modules/space-types/routes.js';
import verificationRoutes from './modules/verification/routes.js';
import { applyRateLimits } from './rate-limit-routes.js';

const router = express.Router();

router.use('/health', healthRoutes);
// Per-IP rate limits on the abuse-prone routes (off in development and tests, see middlewares/rate-limit.ts).
applyRateLimits(router);
router.use('/auth', authRoutes);
router.use('/me', meRoutes);
router.use('/admin', adminRoutes);
// Photos and files use absolute paths (/buildings/:id/photos, /photos/:id, /files/...).
router.use(filesRoutes);
// Catalogue (Phase 5): absolute paths too (/buildings..., /space-types/...).
router.use(buildingsRoutes);
router.use(spaceTypesRoutes);
// Availability (Phase 6): counts, bulk confirm, history, and the Admin follow-up queue.
router.use(availabilityRoutes);
router.use(followUpsRoutes);
// Verification (Phase 8): applicant submissions and the Admin queue (absolute paths).
router.use(verificationRoutes);
// Engagement (Phase 9): viewing requests, reports, and the in-app notification list.
router.use(viewingsRoutes);
router.use(reportsRoutes);
router.use(notificationsRoutes);
// Admin operations (Phase 10): moderation, user administration, audit search, metrics and exports.
router.use(moderationRoutes);
router.use(userAdminRoutes);
router.use(auditRoutes);
router.use(metricsRoutes);
// Privacy (Phase 11): data subject requests, personal data export and erasure (absolute paths).
router.use(dataRequestsRoutes);
// Public side (Phase 7): Guest-friendly via optionalSession. Search, building and space-type pages,
// tap-to-call events, lister profiles and the commute proxy.
router.use(searchRoutes);
router.use(publicPagesRoutes);
router.use(listersRoutes);
router.use(commuteRoutes);
// Release 2 (see Documentation/architecture/release2/00-reconciliation.md). Empty routers until their owner
// fills them in; all paths are absolute. The M-Pesa callback is NOT here: it is mounted in app.ts, outside
// the api-v check. Admin paths (/admin/...) pass the admin guard of the /admin router above first.
router.use(paymentsRoutes); // P1
router.use(passesRoutes); // P1
router.use(assistedSearchRoutes); // P2 (404 FEATURE_DISABLED while ASSISTED_SEARCH_ENABLED is off)
router.use(earningsRoutes); // P2
router.use(visitsRoutes); // P2
router.use(vacancyReportsRoutes); // P2
router.use(viewingQueueRoutes); // P3
router.use(alertsRoutes); // P3
router.use(reviewsRoutes); // P3
router.use(adsRoutes); // P3
router.use(videosRoutes); // P4
router.use('/areas', areasPublicRoutes);
router.use('/currencies', currenciesPublicRoutes);
router.use('/categories', categoriesPublicRoutes);
router.use('/space-categories', categoriesPublicRoutes);
router.use('/service-categories', serviceCategoriesPublicRoutes);

export default router;
