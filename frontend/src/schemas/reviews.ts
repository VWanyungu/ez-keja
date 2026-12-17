import { z } from 'zod';
import type { MessageKey } from '@/i18n/messages';
import type { MessageParams } from '@/i18n/translate';
import { REPORT_REASONS, REVIEW_BODY_MAX, REVIEW_BODY_MIN } from '@/types/review';

type Translate = (key: MessageKey, params?: MessageParams) => string;

/** A review: a whole star rating and an optional text of 10 to 2000 characters (the API's limits). */
export function createReviewSchema(t: Translate) {
  return z.object({
    rating: z.number({ error: t('reviews.form.ratingRequired') }).int().min(1, t('reviews.form.ratingRequired')).max(5),
    body: z
      .string()
      .trim()
      .max(REVIEW_BODY_MAX, t('reviews.form.bodyTooLong', { max: REVIEW_BODY_MAX }))
      .refine((v) => v === '' || v.length >= REVIEW_BODY_MIN, t('reviews.form.bodyTooShort', { min: REVIEW_BODY_MIN })),
  });
}

export type ReviewFormValues = z.infer<ReturnType<typeof createReviewSchema>>;

export function createReportSchema(t: Translate) {
  return z.object({
    reason: z.enum(REPORT_REASONS, { error: t('reviews.report.reasonRequired') }),
    comment: z.string().trim().max(2000, t('reviews.form.bodyTooLong', { max: 2000 })),
  });
}

export type ReportFormValues = z.infer<ReturnType<typeof createReportSchema>>;

/** The reason an Admin gives when hiding or restoring a review; the author is told it (N-51). */
export const moderationReasonSchema = (t: Translate) => z.string().trim().min(1, t('reviews.admin.reasonRequired')).max(500);
