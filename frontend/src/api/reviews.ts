import type {
  AdminReviewsPage,
  ReportReason,
  Review,
  ReviewEligibility,
  ReviewInput,
  ReviewsPage,
} from '@/types/review';
import { api } from './client';

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

export const getBuildingReviews = (buildingId: string, cursor?: string) =>
  api<ReviewsPage>(`/buildings/${buildingId}/reviews?limit=10${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);

export const getReviewEligibility = (buildingId: string) => api<ReviewEligibility>(`/buildings/${buildingId}/reviews/eligibility`);

/** Creates or edits the signed-in user's review of the building (one per building). */
export const saveReview = (buildingId: string, input: ReviewInput) => api<Review>(`/buildings/${buildingId}/reviews`, json('PUT', input));

export const withdrawReview = (buildingId: string) => api<{ id: string }>(`/buildings/${buildingId}/reviews/mine`, json('DELETE'));

export const reportReview = (reviewId: string, input: { reason: ReportReason; comment?: string }) =>
  api<{ duplicate?: boolean }>(`/reviews/${reviewId}/reports`, json('POST', input));

// ---- admin -------------------------------------------------------------------------------------

export interface AdminReviewFilters {
  status?: string;
  reported?: boolean;
  cursor?: string;
}

export const listAdminReviews = ({ status, reported, cursor }: AdminReviewFilters) => {
  const query = new URLSearchParams();
  if (status) query.set('status', status);
  if (reported) query.set('reported', 'true');
  if (cursor) query.set('cursor', cursor);
  return api<AdminReviewsPage>(`/admin/reviews?${query}`);
};

export const moderateReview = (reviewId: string, action: 'hide' | 'restore', reason: string) =>
  api<{ id: string }>(`/admin/reviews/${reviewId}/${action}`, json('POST', { reason }));
