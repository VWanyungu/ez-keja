import { useId, useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { AuthShell } from '@/components/auth/AuthShell';
import { RoleSelect } from '@/components/auth/RoleSelect';
import { FormField, NotchLabel } from '@/components/shared/FormField';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useRegister } from '@/hooks/queries/use-auth';
import { useLanguage } from '@/hooks/use-language';
import { LANGUAGES } from '@/i18n/messages';
import { createRegisterSchema, normalizePhone, type RegisterValues } from '@/schemas/auth';

// Each language is named in itself, whatever the page is showing.
const LANGUAGE_NAMES = { en: 'English', sw: 'Kiswahili' } as const;

export default function RegisterPage() {
  const { language, t } = useLanguage();
  const { mutate, isPending } = useRegister();
  const languageId = useId();
  const resolver = useMemo(() => zodResolver(createRegisterSchema(t)), [t]);
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterValues>({
    resolver,
    defaultValues: { displayName: '', email: '', phone: '', role: 'client', password: '', language, consent: false },
  });

  const onSubmit = (values: RegisterValues) =>
    mutate({
      email: values.email,
      password: values.password,
      displayName: values.displayName,
      phone: normalizePhone(values.phone),
      language: values.language,
      role: values.role,
      privacyNoticeAccepted: true,
    });

  return (
    <AuthShell
      active="register"
      title={t('register.title')}
      footer={
        <>
          {t('register.haveAccount')}
          <Link to="/login" className="text-sm font-medium text-accent-foreground hover:underline">
            {t('nav.login')}
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-6">
        <Controller
          control={control}
          name="role"
          render={({ field }) => <RoleSelect value={field.value} onChange={field.onChange} />}
        />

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

        <div className="relative">
          <NotchLabel htmlFor={languageId}>{t('auth.field.language')}</NotchLabel>
          <Controller
            control={control}
            name="language"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger
                  id={languageId}
                  className="rounded-md border border-border bg-background px-3.5 py-3 text-[15px] font-normal leading-6 transition-colors duration-300 ease-fluid focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LANGUAGES.map((code) => (
                    <SelectItem key={code} value={code}>
                      {LANGUAGE_NAMES[code]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-start gap-3 p-4">
            <Controller
              control={control}
              name="consent"
              render={({ field }) => (
                <Checkbox
                  id="consent"
                  checked={field.value}
                  onCheckedChange={(checked) => field.onChange(checked === true)}
                  onBlur={field.onBlur}
                  aria-invalid={errors.consent ? true : undefined}
                  className="mt-0.5"
                />
              )}
            />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <label htmlFor="consent" className="text-[13px] leading-5">
                {t('register.consent')}
              </label>
              {/* shortcut: there is no privacy page yet, so this lands on the 404 page until one is built. */}
              <Link to="/privacy" className="w-fit text-sm font-medium text-accent-foreground hover:underline">
                {t('register.readNotice')}
              </Link>
            </div>
          </div>
          {errors.consent && (
            <p role="alert" className="px-4 text-xs text-destructive">
              {errors.consent.message}
            </p>
          )}
        </div>

        <Button type="submit" disabled={isPending} className="w-full rounded-md border-0 py-4 shadow-none">
          {isPending ? t('register.submitting') : t('register.submit')}
        </Button>
      </form>
    </AuthShell>
  );
}
