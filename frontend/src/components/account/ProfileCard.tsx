import { useId, useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { UserAvatar } from '@/components/shared/UserAvatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useUpdateProfile } from '@/hooks/queries/use-account';
import { useLogout } from '@/hooks/queries/use-auth';
import { useLanguage } from '@/hooks/use-language';
import { LANGUAGE_NAMES, LANGUAGES } from '@/i18n/messages';
import { createProfileSchema, type ProfileValues } from '@/schemas/account';
import { normalizePhone } from '@/schemas/auth';
import type { Me } from '@/types/auth';

// No borders anywhere on this page: fields are tinted fills instead.
const FIELD = 'rounded-xl border-0 bg-muted';

function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: (id: string) => React.ReactNode }) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children(id)}
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : (
        hint && <p className="text-xs text-muted-foreground">{hint}</p>
      )}
    </div>
  );
}

const toValues = (me: Me): ProfileValues => ({ displayName: me.displayName, phone: me.phone ?? '', language: me.language });

export function ProfileCard({ me }: { me: Me }) {
  const { setLanguage, t } = useLanguage();
  const { mutate, isPending } = useUpdateProfile();
  const resolver = useMemo(() => zodResolver(createProfileSchema(t)), [t]);
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<ProfileValues>({ resolver, defaultValues: toValues(me) });

  const onSubmit = (values: ProfileValues) =>
    mutate(
      { displayName: values.displayName, phone: normalizePhone(values.phone), language: values.language },
      {
        onSuccess: (updated) => {
          // The new saved values become the baseline, so Save goes quiet until the next edit.
          reset(toValues(updated));
          // Follow the language only when this save changed it; the header switch may differ from the saved one.
          if (values.language !== me.language) setLanguage(updated.language);
        },
      },
    );

  return (
    <section aria-label={t('nav.account')}>
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-6">
        <div className="grid gap-6 sm:grid-cols-2 sm:gap-x-4">
          <Field label={t('auth.field.name')} error={errors.displayName?.message}>
            {(id) => (
              <Input id={id} autoComplete="name" aria-invalid={errors.displayName ? true : undefined} className={FIELD} {...register('displayName')} />
            )}
          </Field>
          <Field label={t('auth.field.email')} hint={t('account.emailLocked')}>
            {(id) => <Input id={id} type="email" value={me.email} readOnly className={`${FIELD} text-muted-foreground`} />}
          </Field>
          <Field label={t('auth.field.phone')} hint={t('auth.phoneAlertsOnly')} error={errors.phone?.message}>
            {(id) => (
              <Input
                id={id}
                type="tel"
                autoComplete="tel"
                placeholder="+254 7XX XXX XXX"
                aria-invalid={errors.phone ? true : undefined}
                className={FIELD}
                {...register('phone')}
              />
            )}
          </Field>
          <Field label={t('auth.field.language')}>
            {(id) => (
              <Controller
                control={control}
                name="language"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger
                      id={id}
                      className="rounded-xl bg-muted px-3.5 py-3 text-[15px] font-normal leading-6 focus-visible:ring-1 focus-visible:ring-primary"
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
            )}
          </Field>
        </div>

        <div className="flex justify-end">
          <Button type="submit" disabled={isPending || !isDirty} className="px-6 py-3">
            {isPending ? t('account.saving') : t('account.save')}
          </Button>
        </div>
      </form>
    </section>
  );
}

/** The left column: the avatar overlapping the banner, then who this is. There is no photo or banner upload yet, so both are fixed. */
export function ProfileSummary({ me }: { me: Me }) {
  const { t } = useLanguage();
  const { mutate: logout, isPending } = useLogout();

  return (
    <div className="flex flex-col gap-4">
      <UserAvatar name={me.displayName} className="-mt-16 size-32 rounded-3xl border-4 border-background text-5xl" />
      <div className="min-w-0">
        <p className="truncate text-xl font-semibold leading-7 tracking-[-0.015em]">{me.displayName}</p>
        <p className="truncate text-sm text-muted-foreground">{me.email}</p>
      </div>
      <div className="border-t pt-4">
        <Button variant="ghost" disabled={isPending} onClick={() => logout()} className="-ml-4 px-4 py-2 text-muted-foreground">
          {t('nav.logout')}
        </Button>
      </div>
    </div>
  );
}
