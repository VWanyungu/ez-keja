import type { Router } from 'express';
import { createRateLimiter, type RateLimiter, type Tier } from './middlewares/rate-limit.js';

interface LimitedRoute {
  method: 'get' | 'post' | 'put' | 'patch' | 'delete';
  path: string;
  group: string;
  tier: Tier;
}

// Paths are as seen by the v1 router. Better Auth's own /api/auth/* routes keep Better Auth's limiter.
// Each strict route has its own group so a burst of token refreshes never uses up login attempts.
export const RATE_LIMITED_ROUTES: LimitedRoute[] = [
  { method: 'post', path: '/auth/login', group: 'auth-login', tier: 'strict' },
  { method: 'post', path: '/auth/register', group: 'auth-register', tier: 'strict' },
  { method: 'post', path: '/auth/forgot-password', group: 'auth-forgot-password', tier: 'strict' },
  { method: 'post', path: '/auth/reset-password', group: 'auth-reset-password', tier: 'strict' },
  { method: 'post', path: '/auth/refresh', group: 'auth-refresh', tier: 'strict' },
  { method: 'post', path: '/auth/admin-invites/accept', group: 'auth-invite', tier: 'strict' },
  { method: 'get', path: '/auth/admin-invites/:token', group: 'auth-invite', tier: 'strict' },

  { method: 'post', path: '/buildings/:buildingId/contact-events', group: 'contact-events', tier: 'moderate' },
  { method: 'get', path: '/commute', group: 'commute', tier: 'moderate' },
  { method: 'post', path: '/buildings/:buildingId/photos', group: 'uploads', tier: 'moderate' },
  { method: 'post', path: '/space-types/:spaceTypeId/photos', group: 'uploads', tier: 'moderate' },
  { method: 'post', path: '/files/evidence', group: 'uploads', tier: 'moderate' },

  { method: 'get', path: '/search/buildings', group: 'search', tier: 'generous' },
  { method: 'get', path: '/buildings/:buildingId/public', group: 'public-pages', tier: 'generous' },
  { method: 'get', path: '/space-types/:spaceTypeId/public', group: 'public-pages', tier: 'generous' },
  { method: 'get', path: '/listers/:userId', group: 'public-pages', tier: 'generous' },

  // Release 2, one block per area (allocation in Documentation/architecture/release2/00-reconciliation.md).
  // Payments (P1, P2): money-moving and polling routes. The Daraja callback is deliberately not limited by IP.
  { method: 'post', path: '/passes/purchase', group: 'payments', tier: 'moderate' },
  { method: 'get', path: '/payments/charges', group: 'payments', tier: 'moderate' },
  { method: 'get', path: '/payments/charges/:chargeId', group: 'payments', tier: 'moderate' },
  { method: 'post', path: '/assisted-searches/:searchId/accept-and-pay', group: 'payments', tier: 'moderate' },
  // Visits (P2): the photo upload shares the `uploads` group.
  { method: 'post', path: '/visits/photos', group: 'uploads', tier: 'moderate' },
  // Engagement and advertising (P3). Banner clicks and ad events are counters, so the IP cap is what limits inflation.
  { method: 'post', path: '/viewing-sessions/:sessionId/bookings', group: 'bookings', tier: 'moderate' },
  { method: 'post', path: '/alerts/unsubscribe', group: 'alerts-unsubscribe', tier: 'strict' },
  { method: 'get', path: '/buildings/:buildingId/reviews', group: 'public-pages', tier: 'generous' },
  { method: 'put', path: '/buildings/:buildingId/reviews', group: 'reviews', tier: 'moderate' },
  { method: 'post', path: '/reviews/:reviewId/reports', group: 'reviews', tier: 'moderate' },
  { method: 'get', path: '/ads/banners', group: 'ads', tier: 'generous' },
  { method: 'get', path: '/ads/banners/:bannerId/click', group: 'ads-events', tier: 'moderate' },
  { method: 'post', path: '/ads/events', group: 'ads-events', tier: 'moderate' },
  { method: 'post', path: '/admin/ads/images', group: 'uploads', tier: 'moderate' },
  // Video tours (P4): the byte upload goes straight to storage; these are the API calls around it.
  { method: 'post', path: '/buildings/:buildingId/videos', group: 'uploads', tier: 'moderate' },
  { method: 'post', path: '/videos/:videoId/complete', group: 'uploads', tier: 'moderate' },
  { method: 'get', path: '/buildings/:buildingId/video-tours', group: 'public-pages', tier: 'generous' },
];

export function applyRateLimits(router: Router, limiter: RateLimiter = createRateLimiter()): void {
  for (const { method, path, group, tier } of RATE_LIMITED_ROUTES) {
    router[method](path, limiter.limit(group, tier));
  }
}
