import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { INPUT } from '@/components/assisted-search/fields';
import { Field } from '@/components/lister/editor/fields';
import { Button } from '@/components/ui/button';
import { useAddAdjustment, useRecordPayout } from '@/hooks/queries/use-earnings';
import { useLanguage } from '@/hooks/use-language';
import { createAdjustmentSchema, createPayoutSchema, type AdjustmentInputValues, type AdjustmentValues, type PayoutInputValues, type PayoutValues } from '@/schemas/earnings';

/** Record a payout Admin has already made by M-Pesa. Nothing is sent from here; the API refuses more than the balance. */
export function PayoutForm({ userId, balanceKes }: { userId: string; balanceKes: number }) {
  const { t } = useLanguage();
  const record = useRecordPayout();
  const resolver = useMemo(() => zodResolver(createPayoutSchema(t)), [t]);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<PayoutInputValues, unknown, PayoutValues>({ resolver, defaultValues: { amountKes: balanceKes > 0 ? balanceKes : '', mpesaReceipt: '', paidAt: '', note: '' } });

  const submit = (v: PayoutValues) =>
    record.mutate(
      { userId, amountKes: v.amountKes, mpesaReceipt: v.mpesaReceipt.toUpperCase(), paidAt: new Date(v.paidAt).toISOString(), ...(v.note && { note: v.note }) },
      { onSuccess: () => reset({ amountKes: '', mpesaReceipt: '', paidAt: '', note: '' }) },
    );

  return (
    <form onSubmit={handleSubmit(submit)} noValidate className="flex flex-col gap-4">
      <p className="text-sm leading-6 text-muted-foreground">{t('earnings.form.payoutHint')}</p>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t('earnings.form.amount')} error={errors.amountKes?.message}>
          {(id) => <input id={id} type="number" inputMode="numeric" min={1} className={`${INPUT} w-full`} aria-invalid={errors.amountKes ? true : undefined} {...register('amountKes')} />}
        </Field>
        <Field label={t('earnings.form.receipt')} error={errors.mpesaReceipt?.message}>
          {(id) => <input id={id} autoCapitalize="characters" className={`${INPUT} w-full uppercase`} aria-invalid={errors.mpesaReceipt ? true : undefined} {...register('mpesaReceipt')} />}
        </Field>
        <Field label={t('earnings.form.paidAt')} error={errors.paidAt?.message}>
          {(id) => <input id={id} type="datetime-local" className={`${INPUT} w-full`} aria-invalid={errors.paidAt ? true : undefined} {...register('paidAt')} />}
        </Field>
      </div>
      <Field label={t('earnings.form.note')} error={errors.note?.message}>
        {(id) => <input id={id} className={`${INPUT} w-full`} {...register('note')} />}
      </Field>
      <Button type="submit" variant="solid" className="w-fit" disabled={record.isPending}>
        {t('earnings.form.recordPayout')}
      </Button>
    </form>
  );
}

/** A signed correction with a written reason (a positive amount adds, a negative one takes away). */
export function AdjustmentForm({ userId }: { userId: string }) {
  const { t } = useLanguage();
  const add = useAddAdjustment();
  const resolver = useMemo(() => zodResolver(createAdjustmentSchema(t)), [t]);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<AdjustmentInputValues, unknown, AdjustmentValues>({ resolver, defaultValues: { amountKes: '', note: '' } });
  return (
    <form onSubmit={handleSubmit((v) => add.mutate({ userId, amountKes: v.amountKes, note: v.note }, { onSuccess: () => reset() }))} noValidate className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
        <Field label={t('earnings.form.adjustAmount')} hint={t('earnings.form.adjustHint')} error={errors.amountKes?.message}>
          {(id) => <input id={id} type="number" inputMode="numeric" className={`${INPUT} w-full`} aria-invalid={errors.amountKes ? true : undefined} {...register('amountKes')} />}
        </Field>
        <Field label={t('earnings.form.reason')} error={errors.note?.message}>
          {(id) => <input id={id} className={`${INPUT} w-full`} aria-invalid={errors.note ? true : undefined} {...register('note')} />}
        </Field>
      </div>
      <Button type="submit" variant="solid" className="w-fit" disabled={add.isPending}>
        {t('earnings.form.addAdjustment')}
      </Button>
    </form>
  );
}
