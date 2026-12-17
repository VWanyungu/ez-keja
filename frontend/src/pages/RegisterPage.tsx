import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { Link, useLocation } from 'react-router-dom';
import { AuthShell } from '@/components/auth/AuthShell';
import { ConsentField } from '@/components/auth/ConsentField';
import { LanguageField } from '@/components/auth/LanguageField';
import { FormField } from '@/components/shared/FormField';
import { Button } from '@/components/ui/button';
import { useRegister } from '@/hooks/queries/use-auth';
import { useLanguage } from '@/hooks/use-language';
import { createRegisterSchema, normalizePhone, type RegisterValues } from '@/schemas/auth';

export default function RegisterPage() {
  const { language, t } = useLanguage();
  const { search } = useLocation();
  const { mutate, isPending } = useRegister();
  const resolver = useMemo(() => zodResolver(createRegisterSchema(t)), [t]);
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterValues>({
    resolver,
    defaultValues: { displayName: '', email: '', phone: '', password: '', language, consent: false },
  });

  const onSubmit = (values: RegisterValues) =>
    mutate({
      email: values.email,
      password: values.password,
      displayName: values.displayName,
      phone: normalizePhone(values.phone),
      language: values.language,
      privacyNoticeAccepted: true,
    });

  return (
    <AuthShell
      active="register"
      title={t('register.title')}
      subtitle={t('register.subtitle')}
      footer={
        <>
          {t('register.haveAccount')}
          <Link to={`/login${search}`} className="text-sm font-medium text-accent-foreground hover:underline">
            {t('nav.login')}
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-6">
        <div className="grid gap-6 sm:grid-cols-2 sm:gap-4">
          <FormField
            label={t('auth.field.name')}
            autoComplete="name"
            placeholder={t('auth.placeholder.name')}
            error={errors.displayName?.message}
            {...register('displayName')}
          />
          <FormField
            label={t('auth.field.email')}
            type="email"
            autoComplete="email"
            placeholder={t('auth.placeholder.email')}
            error={errors.email?.message}
            {...register('email')}
          />
          <FormField
            label={t('auth.field.phone')}
            type="tel"
            autoComplete="tel"
            placeholder="+254 7XX XXX XXX"
            hint={t('auth.phoneUse')}
            error={errors.phone?.message}
            {...register('phone')}
          />
          <FormField
            label={t('auth.field.password')}
            type="password"
            autoComplete="new-password"
            placeholder={t('auth.placeholder.password')}
            error={errors.password?.message}
            {...register('password')}
          />
        </div>

        <Controller
          control={control}
          name="language"
          render={({ field }) => <LanguageField value={field.value} onChange={field.onChange} />}
        />

        <Controller
          control={control}
          name="consent"
          render={({ field }) => (
            <ConsentField
              checked={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              error={errors.consent?.message}
            />
          )}
        />

        <Button type="submit" disabled={isPending} className="w-full rounded-md border-0 py-4 shadow-none">
          {isPending ? t('register.submitting') : t('register.submit')}
        </Button>
      </form>
    </AuthShell>
  );
}
