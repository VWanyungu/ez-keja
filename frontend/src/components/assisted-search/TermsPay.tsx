import { useId, useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { FieldError, INPUT, Notice } from '@/components/assisted-search/fields';
import { ArrowUpRightIcon } from '@/components/lister/verification/icons';
import { Button, ButtonIcon } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { ApiError } from '@/api/client';
import { useAcceptAndPay, useTerms } from '@/hooks/queries/use-assisted-search';
import { useLanguage } from '@/hooks/use-language';
import { useErrorMessage } from '@/hooks/use-report-error';
import { formatKes } from '@/lib/kes';
import { createPaySchema } from '@/schemas/assisted-search';
import type { AcceptAndPayResult, AssistedTerms } from '@/types/assisted-search';
import { Gate } from './PageFrame';

interface TermsPayProps {
  searchId: string;
  /** Called once the M-Pesa prompt has been sent. */
  onPaid: (result: AcceptAndPayResult) => void;
  /** A retry after a failed or expired prompt: the terms were already accepted, so only the number is asked for again. */
  retry?: { termsId: string; priceKes: number };
}

/** What the plan includes, in the order the hunter needs it: price, what you get, and what comes back if nothing matches. */
export function TermsSummary({ terms }: { terms: Pick<AssistedTerms, 'priceKes' | 'refundKes' | 'retainedKes' | 'maxViewings' | 'windowDays'> }) {
  const { t } = useLanguage();
  return (
    <div className="flex flex-col gap-5">
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-[40px] font-semibold leading-[48px] tracking-[-0.03em]">{formatKes(terms.priceKes)}</span>
        <span className="text-sm text-muted-foreground">{t('assistedSearch.terms.oneOff')}</span>
      </p>
      <ul className="flex flex-col gap-2 text-[15px] leading-6">
        <li>{t('assistedSearch.terms.includes', { viewings: terms.maxViewings, days: terms.windowDays })}</li>
        <li>{t('assistedSearch.terms.agent')}</li>
      </ul>
      <Notice tone="warning">{t('assistedSearch.terms.unlisted')}</Notice>
      <Notice>{t('assistedSearch.terms.refund', { refund: formatKes(terms.refundKes), kept: formatKes(terms.retainedKes) })}</Notice>
    </div>
  );
}

function PayFields({ terms, searchId, onPaid, retry }: TermsPayProps & { terms: AssistedTerms }) {
  const { t, language } = useLanguage();
  const message = useErrorMessage();
  const id = useId();
  const pay = useAcceptAndPay(searchId);
  const resolver = useMemo(() => zodResolver(createPaySchema(t)), [t]);
  const {
    register,
    control,
    watch,
    handleSubmit,
    formState: { errors },
  } = useForm<{ msisdn: string; accepted: boolean }>({ resolver, defaultValues: { msisdn: '', accepted: Boolean(retry) } });

  const accepted = watch('accepted');
  const price = retry?.priceKes ?? terms.priceKes;
  const submit = (v: { msisdn: string }) =>
    pay.mutate({ termsId: retry?.termsId ?? terms.id, acceptRefundTerms: true, msisdn: v.msisdn }, { onSuccess: onPaid });

  const error = pay.error;
  // At capacity: nobody was charged, say so inline as well as in the toast.
  const atCapacity = error instanceof ApiError && error.code === 'ASSISTED_AT_CAPACITY';
  const body = language === 'sw' ? terms.bodySw : terms.bodyEn;

  return (
    <form onSubmit={handleSubmit(submit)} noValidate className="flex flex-col gap-6">
      {!retry && (
        <>
          <TermsSummary terms={terms} />
          <details className="group text-sm">
            <summary className="w-fit cursor-pointer font-medium text-accent-foreground hover:underline">{t('assistedSearch.terms.readFull')}</summary>
            <p className="mt-3 whitespace-pre-line leading-6 text-muted-foreground">{body}</p>
          </details>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-start gap-3">
              <Controller
                control={control}
                name="accepted"
                render={({ field }) => (
                  <Checkbox id={`${id}-accept`} checked={field.value} onCheckedChange={(next) => field.onChange(next === true)} className="mt-0.5" />
                )}
              />
              <label htmlFor={`${id}-accept`} className="text-[15px] leading-6">
                {t('assistedSearch.terms.accept')}
              </label>
            </div>
            <FieldError>{errors.accepted?.message}</FieldError>
          </div>
        </>
      )}
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-phone`} className="text-sm font-medium">
          {t('assistedSearch.pay.phone')}
        </label>
        <input id={`${id}-phone`} type="tel" inputMode="tel" autoComplete="tel" placeholder="0712 345 678" aria-invalid={errors.msisdn ? true : undefined} className={`${INPUT} w-full`} {...register('msisdn')} />
        {errors.msisdn ? <FieldError>{errors.msisdn.message}</FieldError> : <p className="text-xs text-muted-foreground">{t('assistedSearch.pay.phoneHint')}</p>}
      </div>
      {atCapacity && <Notice tone="warning">{message(error)}</Notice>}
      <PayButton disabled={pay.isPending || !accepted} label={pay.isPending ? t('assistedSearch.pay.sending') : t('assistedSearch.pay.submit', { amount: formatKes(price) })} />
      <p className="text-xs leading-5 text-muted-foreground">{t('assistedSearch.pay.note')}</p>
    </form>
  );
}

function PayButton({ disabled, label }: { disabled: boolean; label: string }) {
  return (
    <Button type="submit" variant="solid" size="lg" className="w-full justify-between" disabled={disabled}>
      {label}
      <ButtonIcon>
        <ArrowUpRightIcon />
      </ButtonIcon>
    </Button>
  );
}

/**
 * Step two. The terms and the refund terms are on screen, in full, before the number is asked for, and the pay button
 * stays unusable until the box is ticked (the API also refuses a missing `acceptRefundTerms`).
 */
export function TermsPay(props: TermsPayProps) {
  const terms = useTerms();
  return (
    <Gate query={terms} data={terms.data}>
      {(data) => <PayFields {...props} terms={data} />}
    </Gate>
  );
}
