// Contract: 03-engagement-advertising.md, sections 2.3, 3.3 and 4.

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
  authorName: string;
  createdAt: string;
  /** Set when the author edited it; the UI shows "edited". */
  editedAt: string | null;
  /** True for the signed-in reader's own review. */
  mine?: boolean;
}

export interface ReviewsPage {
  summary: ReviewSummary;
  items: Review[];
  nextCursor: string | null;
}

export type NotEligibleReason = 'NO_COMPLETED_VIEWING' | 'OWN_BUILDING' | 'ACCOUNT_TOO_NEW' | 'REVIEW_HIDDEN';

export interface ReviewEligibility {
  canReview: boolean;
  reason?: NotEligibleReason;
}

export interface ReviewInput {
  rating: RatingStar;
  body?: string;
}

export const REPORT_REASONS = ['abusive', 'fake', 'personal_info', 'spam', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export type ReviewStatus = 'published' | 'hidden' | 'withdrawn';

/** A row of the admin queue, most reported first. */
export interface AdminReview {
  id: string;
  building: { id: string; name: string };
  authorName: string;
  rating: RatingStar;
  body: string | null;
  status: ReviewStatus;
  hiddenReason: string | null;
  openReportCount: number;
  reportReasons: ReportReason[];
  createdAt: string;
}

export interface AdminReviewsPage {
  items: AdminReview[];
  nextCursor: string | null;
}
