import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Field, TextArea } from '@/components/lister/editor/fields';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/viewing/NativeSelect';
import { useLanguage } from '@/hooks/use-language';
import { createReportSchema, type ReportFormValues } from '@/schemas/reviews';
import type { ReportReason } from '@/types/review';
import { REPORT_REASONS } from '@/types/review';

export interface ReportReviewFormProps {
  pending?: boolean;
  onSubmit: (input: { reason: ReportReason; comment?: string }) => void;
  onCancel: () => void;
}

/** Report a review to Azkeja: a reason and an optional comment. Shown inline under the review (no dialog). */
export function ReportReviewForm({ pending = false, onSubmit, onCancel }: ReportReviewFormProps) {
  const { t } = useLanguage();
  const form = useForm<ReportFormValues>({ resolver: zodResolver(createReportSchema(t)), defaultValues: { comment: '' } });
  const { errors } = form.formState;
  return (
    <form noValidate className="flex flex-col gap-3 rounded-2xl bg-muted p-4" onSubmit={form.handleSubmit(({ reason, comment }) => onSubmit({ reason, ...(comment ? { comment } : {}) }))}>
      <Field label={t('reviews.report.reason')} error={errors.reason?.message}>
        {(id) => (
          <NativeSelect id={id} defaultValue="" className="bg-background" aria-invalid={errors.reason ? true : undefined} {...form.register('reason')}>
            <option value="" disabled>
              {t('reviews.report.choose')}
            </option>
            {REPORT_REASONS.map((reason) => (
              <option key={reason} value={reason}>
                {t(`reviews.report.reasons.${reason}` as const)}
              </option>
            ))}
          </NativeSelect>
        )}
      </Field>
      <Field label={t('reviews.report.comment')} error={errors.comment?.message}>
        {(id) => <TextArea id={id} maxLength={2000} className="min-h-[72px] bg-background" {...form.register('comment')} />}
      </Field>
      <div className="flex gap-2">
        <Button type="submit" variant="solid" className="px-5 py-2" disabled={pending}>
          {t('reviews.report.send')}
        </Button>
        <Button type="button" variant="ghost" className="px-5 py-2" onClick={onCancel}>
          {t('reviews.report.cancel')}
        </Button>
      </div>
    </form>
  );
}
