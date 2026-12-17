import { Link, useLocation } from 'react-router-dom';
import calendarUrl from '@/assets/icons/calendar.svg';
import phoneUrl from '@/assets/icons/phone.svg';
import sealUrl from '@/assets/icons/seal.svg';
import { useLanguage } from '@/hooks/use-language';
import type { MessageKey } from '@/i18n/messages';
import { cn } from '@/lib/utils';

type AuthTab = 'register' | 'login';

interface AuthShellProps {
  active: AuthTab;
  title: string;
  subtitle?: string;
  /** The line under the form that points to the other tab. */
  footer: React.ReactNode;
  children: React.ReactNode;
}

const TABS: { id: AuthTab; to: string; label: MessageKey }[] = [
  { id: 'register', to: '/register', label: 'nav.register' },
  { id: 'login', to: '/login', label: 'nav.login' },
];

const BENEFITS: { icon: string; title: MessageKey; body: MessageKey }[] = [
  { icon: calendarUrl, title: 'auth.benefit.viewing', body: 'auth.benefit.viewingBody' },
  { icon: phoneUrl, title: 'auth.benefit.phone', body: 'auth.benefit.phoneBody' },
  { icon: sealUrl, title: 'auth.benefit.trust', body: 'auth.benefit.trustBody' },
];

function Benefits() {
  const { t } = useLanguage();
  return (
    <aside className="flex flex-col gap-7 rounded-2xl bg-accent p-6 sm:p-10 lg:w-[460px] lg:shrink-0 lg:self-start">
      <h2 className="text-[32px] font-semibold leading-10 tracking-[-0.02em]">{t('auth.benefit.title')}</h2>
      <ul className="flex flex-col gap-7">
        {BENEFITS.map(({ icon, title, body }) => (
          <li key={title} className="flex items-start gap-3.5">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-background">
              <img src={icon} alt="" className="size-5" />
            </span>
            <div className="flex min-w-0 flex-col gap-0.5">
              <h3 className="text-lg font-semibold leading-[26px] tracking-[-0.01em]">{t(title)}</h3>
              <p className="text-[13px] leading-5 text-foreground/80">{t(body)}</p>
            </div>
          </li>
        ))}
      </ul>
    </aside>
  );
}

/** Hunter sign-up and log in share one page frame: tabs, the form, and the benefits panel beside it. */
export function AuthShell({ active, title, subtitle, footer, children }: AuthShellProps) {
  const { t } = useLanguage();
  // The tabs keep the query, so a `returnTo` survives a switch between log in and register.
  const { search } = useLocation();
  return (
    <section className="px-4 pb-14 pt-[164px] md:px-10 lg:px-20">
      <div className="mx-auto flex max-w-[1280px] flex-col gap-12 lg:flex-row">
        <div className="flex min-w-0 flex-1 flex-col gap-6">
          <nav aria-label={t('auth.tabs')} className="flex gap-7">
            {TABS.map(({ id, to, label }) => (
              <Link
                key={id}
                to={`${to}${search}`}
                aria-current={id === active ? 'page' : undefined}
                className={cn(
                  'flex flex-col gap-2.5 text-sm font-medium transition-colors duration-300 ease-fluid',
                  id === active ? 'text-accent-foreground' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {t(label)}
                <span className={cn('h-0.5 w-full', id === active ? 'bg-primary' : 'bg-transparent')} />
              </Link>
            ))}
          </nav>
          <div className="flex flex-col gap-2">
            <h1 className="text-[32px] font-semibold leading-10 tracking-[-0.02em]">{title}</h1>
            {subtitle && <p className="text-[15px] leading-6 text-muted-foreground">{subtitle}</p>}
          </div>
          {children}
          <p className="flex justify-center gap-1.5 text-[13px] leading-5 text-muted-foreground">{footer}</p>
          {/* Listers cannot sign themselves up: Azkeja onboards them. */}
          <p className="text-center text-[13px] leading-5 text-muted-foreground">{t('listing.contact')}</p>
        </div>
        <Benefits />
      </div>
    </section>
  );
}
