import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AuthShell } from '@/components/auth/AuthShell';
import { FormField } from '@/components/shared/FormField';
import { Button } from '@/components/ui/button';
import { useLogin } from '@/hooks/queries/use-auth';
import { useLanguage } from '@/hooks/use-language';

export default function LoginPage() {
  const { t } = useLanguage();
  const { search } = useLocation();
  const { mutate, isPending } = useLogin();
  // Two fields, so plain state is enough; the API is the judge of the credentials.
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  return (
    <AuthShell
      active="login"
      title={t('login.title')}
      footer={
        <>
          {t('login.noAccount')}
          <Link to={`/register${search}`} className="text-sm font-medium text-accent-foreground hover:underline">
            {t('nav.register')}
          </Link>
        </>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          mutate({ email: email.trim(), password });
        }}
        className="flex flex-col gap-6"
      >
        <FormField
          label={t('auth.field.email')}
          type="email"
          autoComplete="username"
          placeholder={t('auth.placeholder.email')}
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <FormField
          label={t('auth.field.password')}
          type="password"
          autoComplete="current-password"
          placeholder={t('auth.placeholder.passwordLogin')}
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <Button type="submit" disabled={isPending} className="w-full rounded-md border-0 py-4 shadow-none">
          {isPending ? t('login.submitting') : t('nav.login')}
        </Button>
      </form>
    </AuthShell>
  );
}
