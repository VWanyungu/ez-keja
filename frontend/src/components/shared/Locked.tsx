import { Link, useLocation } from 'react-router-dom';
import { LockIcon } from '@/components/pass/icons';
import { loginPath, passPath } from '@/components/pass/links';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/hooks/use-language';
import type { MessageKey } from '@/i18n/messages';
import { cn } from '@/lib/utils';
import type { Access, PassFeature } from '@/types/pass';

interface LockedProps {
  feature: PassFeature;
  /** The `access` block of the payload the page already fetched. Without one nothing is locked. */
  access: Access | undefined;
  /**
   * `chip`: a small static label, safe inside a card that is itself a link.
   * `link`: an inline text link. `panel`: a block with the reason and a button (detail pages).
   */
  variant?: 'chip' | 'link' | 'panel';
  /** Where to come back to after the pass is bought; defaults to the current page. */
  returnTo?: string;
  /** Shown when the feature is open to this viewer, so a call site can wrap the real content. */
  children?: React.ReactNode;
  className?: string;
}

const FEATURE_LABEL: Record<PassFeature, MessageKey> = {
  vacancies: 'pass.lock.vacancies',
  contact: 'pass.lock.contact',
  viewing: 'pass.lock.viewing',
};

const FEATURE_BODY: Record<PassFeature, MessageKey> = {
  vacancies: 'pass.lock.vacanciesBody',
  contact: 'pass.lock.contactBody',
  viewing: 'pass.lock.viewingBody',
};

/**
 * The one lock state of the pass. Open for this viewer: renders `children`. Locked: a guest is sent to log in
 * and from there to /pass; a logged-in viewer goes straight to /pass. The payload decides; this never guesses.
 */
export function Locked({ feature, access, variant = 'panel', returnTo, children, className }: LockedProps) {
  const { t } = useLanguage();
  const location = useLocation();

  if (!access || access[feature]) return <>{children}</>;

  const isGuest = access.lockedReason === 'login';
  const target = passPath(returnTo ?? `${location.pathname}${location.search}`, feature);
  const href = isGuest ? loginPath(target) : target;
  const cta = t(isGuest ? 'pass.lock.loginCta' : 'pass.lock.passCta');
  const label = t(FEATURE_LABEL[feature]);

  if (variant === 'chip') {
    return (
      <span className={cn('inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground', className)}>
        <LockIcon className="size-3.5" />
        <span className="sr-only">{label}: </span>
        {t(isGuest ? 'pass.lock.chipLogin' : 'pass.lock.chipPass')}
      </span>
    );
  }

  if (variant === 'link') {
    return (
      <Link
        to={href}
        className={cn(
          'inline-flex items-center gap-1.5 rounded text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          className,
        )}
      >
        <LockIcon className="size-4" />
        <span className="sr-only">{label}: </span>
        {cta}
      </Link>
    );
  }

  return (
    <section aria-label={label} className={cn('flex flex-col items-start gap-4 rounded-2xl bg-muted p-5 sm:p-6', className)}>
      <span className="flex size-10 items-center justify-center rounded-full bg-background text-accent-foreground">
        <LockIcon className="size-5" />
      </span>
      <div className="flex flex-col gap-1">
        <h3 className="text-lg font-semibold leading-6 tracking-[-0.01em]">{t(isGuest ? 'pass.lock.loginTitle' : 'pass.lock.passTitle')}</h3>
        <p className="text-sm leading-5 text-muted-foreground">{t(FEATURE_BODY[feature])}</p>
        {isGuest && <p className="text-sm leading-5 text-muted-foreground">{t('pass.lock.loginHint')}</p>}
      </div>
      <Button asChild variant="solid" className="px-5 py-3">
        <Link to={href}>{cta}</Link>
      </Button>
    </section>
  );
}
