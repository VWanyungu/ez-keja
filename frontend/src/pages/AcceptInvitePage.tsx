import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { Link, useParams } from 'react-router-dom';
import { ConsentField } from '@/components/auth/ConsentField';
import { LanguageField } from '@/components/auth/LanguageField';
import { FormField } from '@/components/shared/FormField';
import { LoadingState } from '@/components/shared/LoadingState';
import { Button } from '@/components/ui/button';
import { useAcceptInvite, useInvitePreview } from '@/hooks/queries/use-auth';
import { useLanguage } from '@/hooks/use-language';
import { createAcceptInviteSchema, normalizePhone, type AcceptInviteValues } from '@/schemas/auth';
import type { InvitePreview } from '@/api/auth';

const FRAME = 'px-4 pb-14 pt-[164px] md:px-10 lg:px-20';

function InviteForm({ token, invite }: { token: string; invite: InvitePreview }) {
  const { language, t } = useLanguage();
  const { mutate, isPending } = useAcceptInvite();
  const resolver = useMemo(() => zodResolver(createAcceptInviteSchema(t)), [t]);
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<AcceptInviteValues>({
    resolver,
    defaultValues: { displayName: invite.displayName, phone: '', password: '', language, consent: false },
  });

  // The API signs the new account in, so GuestRoute sends the person on once the session reloads.
  const onSubmit = (values: AcceptInviteValues) =>
    mutate({
      token,
      password: values.password,
      displayName: values.displayName,
      phone: normalizePhone(values.phone),
      language: values.language,
      privacyNoticeAccepted: true,
    });

  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-[32px] font-semibold leading-10 tracking-[-0.02em]">{t('invite.title')}</h1>
        <p className="text-[15px] leading-6 text-muted-foreground">
          {t('invite.intro', { role: t(`invite.role.${invite.role}`) })}
        </p>
      </div>
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-6">
        <div className="grid gap-6 sm:grid-cols-2 sm:gap-4">
          <FormField
            label={t('auth.field.name')}
            autoComplete="name"
            error={errors.displayName?.message}
            {...register('displayName')}
          />
          <FormField
            label={t('auth.field.email')}
            type="email"
            value={invite.email}
            readOnly
            hint={t('invite.emailHint')}
            className="[&_input]:bg-muted"
          />
          <FormField
            label={t('auth.field.phone')}
            type="tel"
            autoComplete="tel"
            placeholder="+254 7XX XXX XXX"
            hint={t('auth.phoneAlertsOnly')}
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
          {isPending ? t('invite.submitting') : t('invite.submit')}
        </Button>
      </form>
    </>
  );
}

/** The page an admin's invite e-mail links to: the invitee confirms their details, sets a password and is signed in. */
export default function AcceptInvitePage() {
  const { token = '' } = useParams();
  const { t } = useLanguage();
  const { data: invite, isPending } = useInvitePreview(token);

  return (
    <section className={FRAME}>
      <div className="mx-auto flex max-w-[560px] flex-col gap-6">
        {isPending ? (
          <LoadingState />
        ) : invite ? (
          <InviteForm token={token} invite={invite} />
        ) : (
          <div role="alert" className="flex flex-col gap-2 rounded-2xl bg-accent p-6 sm:p-10">
            <h1 className="text-[32px] font-semibold leading-10 tracking-[-0.02em]">{t('invite.invalidTitle')}</h1>
            <p className="text-[15px] leading-6 text-foreground/80">{t('invite.invalidBody')}</p>
          </div>
        )}
        <p className="flex justify-center gap-1.5 text-[13px] leading-5 text-muted-foreground">
          {t('register.haveAccount')}
          <Link to="/login" className="text-sm font-medium text-accent-foreground hover:underline">
            {t('nav.login')}
          </Link>
        </p>
      </div>
    </section>
  );
}
