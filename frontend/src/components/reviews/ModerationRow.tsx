import { useState } from 'react';
import { Link } from 'react-router-dom';
import { RatingStars } from '@/components/reviews/RatingStars';
import { Field } from '@/components/lister/editor/fields';
import { Button } from '@/components/ui/button';
import { FieldInput } from '@/components/viewing/NativeSelect';
import { useModerateReview } from '@/hooks/queries/use-reviews';
import { useLanguage } from '@/hooks/use-language';
import { formatDay } from '@/lib/datetime';
import { moderationReasonSchema } from '@/schemas/reviews';
import type { AdminReview } from '@/types/review';

/** One review in the admin queue, with Hide (published) or Restore (hidden). Both ask for a reason that the author is told. */
export function ModerationRow({ review }: { review: AdminReview }) {
  const { t, language } = useLanguage();
  const moderate = useModerateReview();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();
  const action = review.status === 'hidden' ? 'restore' : 'hide';
  const canAct = review.status === 'published' || review.status === 'hidden';

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = moderationReasonSchema(t).safeParse(reason);
    if (!parsed.success) return setError(parsed.error.issues[0]?.message);
    setError(undefined);
    moderate.mutate({ reviewId: review.id, action, reason: parsed.data }, { onSuccess: () => { setAsking(false); setReason(''); } });
  };

  return (
    <li className="flex flex-col gap-2 py-5 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <RatingStars value={review.rating} />
        <Link to={`/buildings/${review.building.id}`} className="font-medium hover:underline">
          {review.building.name}
        </Link>
        <span className="text-sm text-muted-foreground">
          {review.author.displayName} · {formatDay(review.createdAt, language)}
        </span>
      </div>
      <p className="text-sm font-medium">
        <span className={review.openReports > 0 ? 'text-destructive' : 'text-muted-foreground'}>
          {review.openReports > 0 ? t('reviews.admin.openReports', { count: review.openReports }) : t('reviews.admin.noReports')}
        </span>
        <span className="text-muted-foreground"> · {t(`reviews.admin.status.${review.status}` as const)}</span>
      </p>
      {review.body && <p className="whitespace-pre-line text-[15px] leading-6">{review.body}</p>}
      {review.status === 'hidden' && review.hiddenReason && <p className="text-sm text-muted-foreground">{t('reviews.admin.hiddenFor', { reason: review.hiddenReason })}</p>}
      {canAct && !asking && (
        <Button variant="soft" className="w-fit px-4 py-1.5" onClick={() => setAsking(true)}>
          {t(`reviews.admin.${action}` as const)}
        </Button>
      )}
      {asking && (
        <form noValidate className="flex flex-col gap-3 rounded-2xl bg-muted p-4" onSubmit={submit}>
          <Field label={t('reviews.admin.reason')} hint={t('reviews.admin.reasonHint')} error={error}>
            {(id) => <FieldInput id={id} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} className="bg-background" aria-invalid={error ? true : undefined} />}
          </Field>
          <div className="flex gap-2">
            <Button type="submit" variant="solid" className="px-5 py-2" disabled={moderate.isPending}>
              {t(`reviews.admin.${action}Confirm` as const)}
            </Button>
            <Button type="button" variant="ghost" className="px-5 py-2" onClick={() => setAsking(false)}>
              {t('reviews.report.cancel')}
            </Button>
          </div>
        </form>
      )}
    </li>
  );
}
