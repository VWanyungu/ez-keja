import { Link, useLocation } from 'react-router-dom';
import { loginPath } from '@/components/pass/links';
import { LanguageSwitch } from '@/components/layout/LanguageSwitch';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { UserAvatar } from '@/components/shared/UserAvatar';
import { Button } from '@/components/ui/button';
import { useSession } from '@/hooks/queries/use-session';
import { useLanguage } from '@/hooks/use-language';
import type { MessageKey } from '@/i18n/messages';
import { LISTER_ROLES } from '@/lib/lister';
import { roleLinks } from '@/lib/nav-links';
import { cn } from '@/lib/utils';
import type { MeWithAgentType } from '@/types/visits';

const LINKS: { label: MessageKey; to: string }[] = [
  { label: 'nav.findRental', to: '/search' },
  { label: 'nav.services', to: '/services' },
];

// Messages is in the design but has no page yet, so it is left out until it does.
const LISTER_LINKS: { label: MessageKey; to: string }[] = [
  { label: 'lister.nav.buildings', to: '/lister/buildings' },
  { label: 'lister.nav.verification', to: '/lister/verification' },
  { label: 'lister.nav.account', to: '/account' },
];

// The bar is teal, so the page's ink colours are re-pointed to white inside it: the shared language and theme controls then read correctly without changes.
const BAR_VARS = '[--foreground:0_0%_100%] [--muted-foreground:0_0%_82%] [--subtle-foreground:0_0%_82%] [--ring:0_0%_100%]';
const LINK = 'transition-colors duration-500 ease-fluid hover:text-foreground';
// A white button on the teal bar, squarer than the pill used on the page.
const CTA = 'rounded-lg border-0 bg-white text-primary shadow-none hover:bg-white/90';

/** A flat full-width bar fixed to the top. AppLayout pulls the page up by its 64px height so each page can start at the very top. */
export function SiteHeader() {
  const { pathname, search } = useLocation();
  const { t } = useLanguage();
  const { user, isPending } = useSession();
  // "Find a rental" is the section both the home page and the search results belong to.
  const isActive = (to: string) => (to === '/search' ? pathname === '/' || pathname.startsWith('/search') : pathname.startsWith(to));
  const isLister = Boolean(user?.roles.some((role) => (LISTER_ROLES as readonly string[]).includes(role)));
  // A lister's "My account" is part of the lister area, so it keeps the lister navigation.
  const inLister = pathname.startsWith('/lister') || (pathname === '/account' && isLister);
  const links = inLister ? LISTER_LINKS : LINKS;
  // The first two pages of the person's role (hunter: pass and viewings; agent and admin: their queue and earnings); the account page lists them all.
  const roleNav = !inLister && user ? roleLinks(user as MeWithAgentType).slice(0, 2) : [];

  return (
    <header className={cn('sticky top-0 z-30 flex h-16 w-full items-center justify-between border-b border-white/15 bg-primary px-4 text-foreground md:px-10 lg:px-[max(5rem,calc((100%-1280px)/2))]', BAR_VARS)}>
      <div className="flex items-center gap-10">
        <Link to="/" className="text-lg font-semibold tracking-tight">
          KHunt
        </Link>
        <nav aria-label={t('nav.main')} className="hidden items-center gap-7 text-sm font-medium md:flex">
          {links.map(({ label, to }) => (
            <Link key={to} to={to} className={cn(LINK, isActive(to) ? 'text-foreground' : 'text-muted-foreground')}>
              {t(label)}
            </Link>
          ))}
          {roleNav.map(({ label, to }) => (
            <Link key={to} to={to} className={cn(LINK, 'hidden lg:inline', isActive(to) ? 'text-foreground' : 'text-muted-foreground')}>
              {t(label)}
            </Link>
          ))}
        </nav>
      </div>
      <div className="flex items-center gap-4 md:gap-5">
        <div className="hidden items-center gap-5 border-r border-white/20 pr-5 text-xs font-medium lg:flex">
          <Link to="/" className={cn(LINK, inLister && 'text-muted-foreground')}>
            {t('nav.forRenters')}
          </Link>
          {isLister ? (
            <Link to="/lister/buildings" className={cn(LINK, !inLister && 'text-muted-foreground')}>
              {t('nav.forListers')}
            </Link>
          ) : (
            <span className="text-muted-foreground">{t('nav.forListers')}</span>
          )}
        </div>
        <div className="flex items-center gap-2 text-xs font-medium">
          <LanguageSwitch />
          <ThemeToggle />
        </div>
        {user ? (
          <Link
            to="/account"
            aria-label={t('nav.account')}
            className="rounded-full transition-transform duration-500 ease-fluid hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-95"
          >
            <UserAvatar name={user.displayName} className="size-10 text-base" />
          </Link>
        ) : (
          // Nothing while the session is still loading, so a signed-in visitor never sees these flash.
          !isPending && (
            <>
              <Link to={loginPath(`${pathname}${search}`)} className={cn(LINK, 'text-sm font-medium text-muted-foreground')}>
                {t('nav.login')}
              </Link>
              <Button asChild variant="solid" className={CTA}>
                <Link to="/register">{t('nav.register')}</Link>
              </Button>
            </>
          )
        )}
      </div>
    </header>
  );
}
