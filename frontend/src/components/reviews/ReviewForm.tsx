import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { Field, TextArea } from '@/components/lister/editor/fields';
import { StarIcon } from '@/components/reviews/RatingStars';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/hooks/use-language';
import { cn } from '@/lib/utils';
import { createReviewSchema, type ReviewFormValues } from '@/schemas/reviews';
import type { RatingStar, ReviewInput } from '@/types/review';

export interface ReviewFormProps {
  /** The reader's earlier review, when it is known, to edit. */
  initial?: { rating: RatingStar; body: string | null };
  pending?: boolean;
  onSubmit: (input: ReviewInput) => void;
  /** Shown when the reader already has a review: withdraws it. */
  onWithdraw?: () => void;
  className?: string;
}

/** Write or update a review: pick 1 to 5 stars, optionally add text. Data-agnostic: the parent saves it. */
export function ReviewForm({ initial, pending = false, onSubmit, onWithdraw, className }: ReviewFormProps) {
  const { t } = useLanguage();
  const form = useForm<ReviewFormValues>({
    resolver: zodResolver(createReviewSchema(t)),
    defaultValues: { rating: initial?.rating ?? (0 as unknown as number), body: initial?.body ?? '' },
  });
  const { errors } = form.formState;

  return (
    <form
      noValidate
      className={cn('flex flex-col gap-4', className)}
      onSubmit={form.handleSubmit(({ rating, body }) => onSubmit({ rating: rating as RatingStar, ...(body ? { body } : {}) }))}
    >
      <Controller
        control={form.control}
        name="rating"
        render={({ field }) => (
          <div role="radiogroup" aria-label={t('reviews.form.rating')} className="flex flex-col gap-1.5">
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={field.value === n}
                  aria-label={t('reviews.stars', { value: n })}
                  onClick={() => field.onChange(n)}
                  className="rounded-md p-1 transition-transform duration-500 ease-fluid focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-90"
                >
                  <StarIcon filled={field.value >= n} className="size-7" />
                </button>
              ))}
            </div>
            {errors.rating && (
              <p role="alert" className="text-xs text-destructive">
                {errors.rating.message}
              </p>
            )}
          </div>
        )}
      />
      <Field label={t('reviews.form.body')} hint={t('reviews.form.bodyHint')} error={errors.body?.message}>
        {(id) => <TextArea id={id} maxLength={2000} aria-invalid={errors.body ? true : undefined} {...form.register('body')} />}
      </Field>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" variant="solid" className="px-6 py-2.5" disabled={pending}>
          {initial || onWithdraw ? t('reviews.form.update') : t('reviews.form.submit')}
        </Button>
        {onWithdraw && (
          <Button type="button" variant="soft" className="px-6 py-2.5" disabled={pending} onClick={onWithdraw}>
            {t('reviews.form.withdraw')}
          </Button>
        )}
      </div>
    </form>
  );
}
