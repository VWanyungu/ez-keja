// Mirrors backend/v1/modules/reviews (service.ts, summary.ts, schemas.ts).

export type RatingStar = 1 | 2 | 3 | 4 | 5;

export interface ReviewSummary {
  /** One decimal; null while the building has fewer than the minimum reviews (3). */
  average: number | null;
  count: number;
  distribution: Record<RatingStar, number>;
}

/** What a search card carries: the same average and count, without the distribution. */
export type CardRating = Pick<ReviewSummary, 'average' | 'count'>;

export interface Review {
  id: string;
  rating: RatingStar;
  body: string | null;
  /** The first word of the author's display name. */
  author: string;
  /** True once the author edited it; the UI shows "edited". */
  edited: boolean;
  createdAt: string;
}

export interface ReviewsPage {
  summary: ReviewSummary;
  items: Review[];
  nextCursor: string | null;
}

export type NotEligibleReason = 'NO_COMPLETED_VIEWING' | 'OWN_BUILDING' | 'ACCOUNT_TOO_NEW' | 'REVIEW_HIDDEN';

export interface ReviewEligibility {
  canReview: boolean;
  reason: NotEligibleReason | null;
  /** The reader's own published review, if any (so the form says "update"). */
  reviewId: string | null;
}

export interface ReviewInput {
  rating: RatingStar;
  body?: string;
}

export const REVIEW_BODY_MIN = 10;
export const REVIEW_BODY_MAX = 2000;

export const REPORT_REASONS = ['abusive', 'fake', 'personal_info', 'inaccurate', 'suspicious'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export type ReviewStatus = 'published' | 'hidden' | 'withdrawn';

/** A row of the admin queue, reviews with open reports first. */
export interface AdminReview {
  id: string;
  building: { id: string; name: string };
  author: { id: string; displayName: string };
  rating: RatingStar;
  body: string | null;
  status: ReviewStatus;
  hiddenReason: string | null;
  openReports: number;
  createdAt: string;
}

export interface AdminReviewsPage {
  items: AdminReview[];
  nextCursor: string | null;
}
