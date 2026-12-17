import { useId, useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Button, ButtonIcon } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useLanguage } from '@/hooks/use-language';
import type { MyPass } from '@/types/pass';
import { formatDate, formatKes } from './format';
import { ArrowUpRightIcon } from './icons';
import { createPassFormSchema, toMsisdn, type PassFormValues } from './schema';

interface PassFormProps {
  pass: MyPass;
  /** The profile phone, offered as a starting point. */
  defaultPhone: string;
  isPending: boolean;
  /** Receives the number in +254 form. */
  onSubmit: (msisdn: string) => void;
}

export function PassForm({ pass, defaultPhone, isPending, onSubmit }: PassFormProps) {
  const { t, language } = useLanguage();
  const id = useId();
  const resolver = useMemo(() => zodResolver(createPassFormSchema(t)), [t]);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<PassFormValues>({ resolver, defaultValues: { phone: defaultPhone } });

  const submit = ({ phone }: PassFormValues) => {
    const msisdn = toMsisdn(phone);
    if (msisdn) onSubmit(msisdn);
  };
  const { amountKes, durationDays } = pass.price;

  return (
    <form onSubmit={handleSubmit(submit)} noValidate className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-medium uppercase tracking-[0.12em] text-muted-foreground">{t('pass.form.title')}</h2>
        <p className="flex flex-wrap items-baseline gap-x-2 text-foreground">
          <span className="text-[40px] font-semibold leading-[48px] tracking-[-0.03em]">{t('pass.price', { amount: formatKes(amountKes) })}</span>
          <span className="text-sm text-muted-foreground">{t('pass.priceFor', { days: durationDays })}</span>
        </p>
        {pass.extendsTo && <p className="text-sm text-accent-foreground">{t('pass.form.extends', { date: formatDate(pass.extendsTo, language) })}</p>}
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={id} className="text-sm font-medium">
          {t('pass.form.phone')}
        </label>
        <Input
          id={id}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="0712 345 678"
          aria-invalid={errors.phone ? true : undefined}
          aria-describedby={`${id}-note`}
          className="rounded-xl border-0 bg-background"
          {...register('phone')}
        />
        {errors.phone ? (
          <p id={`${id}-note`} role="alert" className="text-xs text-destructive">
            {errors.phone.message}
          </p>
        ) : (
          <p id={`${id}-note`} className="text-xs text-muted-foreground">
            {t('pass.form.phoneHint')}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <Button type="submit" variant="solid" size="lg" disabled={isPending} className="w-full justify-between">
          {isPending ? t('pass.form.submitting') : t('pass.form.submit', { amount: formatKes(amountKes) })}
          <ButtonIcon>
            <ArrowUpRightIcon />
          </ButtonIcon>
        </Button>
        <p className="text-xs leading-5 text-muted-foreground">{t('pass.noRenewal')}</p>
      </div>
    </form>
  );
}
