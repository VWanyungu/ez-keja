import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { Field, Chip, TextArea } from '@/components/lister/editor/fields';
import { Button } from '@/components/ui/button';
import { useSubmitOutcome } from '@/hooks/queries/use-assisted-search';
import { useLanguage } from '@/hooks/use-language';
import { createOutcomeSchema, type OutcomeValues } from '@/schemas/assisted-search';

/** How the search ended. "Nothing found" needs a written summary (20+ characters) and at least one time entry; the agent is paid either way once Admin closes it. */
export function OutcomeForm({ searchId }: { searchId: string }) {
  const { t } = useLanguage();
  const submit = useSubmitOutcome(searchId);
  const resolver = useMemo(() => zodResolver(createOutcomeSchema(t)), [t]);
  const {
    register,
    control,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<OutcomeValues>({ resolver, defaultValues: { outcome: 'found', summary: '' } });
  const outcome = watch('outcome');

  return (
    <form onSubmit={handleSubmit((v) => submit.mutate({ outcome: v.outcome, ...(v.summary && { summary: v.summary }) }))} noValidate className="flex flex-col gap-4">
      <Controller
        control={control}
        name="outcome"
        render={({ field }) => (
          <div role="group" aria-label={t('assistedSearch.outcome.label')} className="flex flex-wrap gap-2">
            <Chip selected={field.value === 'found'} onClick={() => field.onChange('found')}>
              {t('assistedSearch.outcome.optionFound')}
            </Chip>
            <Chip selected={field.value === 'nothing_found'} onClick={() => field.onChange('nothing_found')}>
              {t('assistedSearch.outcome.optionNothing')}
            </Chip>
          </div>
        )}
      />
      <Field label={t('assistedSearch.outcome.summary')} hint={outcome === 'nothing_found' ? t('assistedSearch.outcome.summaryHintNothing') : t('assistedSearch.outcome.summaryHint')} error={errors.summary?.message}>
        {(id) => <TextArea id={id} maxLength={2000} aria-invalid={errors.summary ? true : undefined} {...register('summary')} />}
      </Field>
      <Button type="submit" variant="solid" className="w-fit" disabled={submit.isPending}>
        {t('assistedSearch.outcome.submit')}
      </Button>
    </form>
  );
}
