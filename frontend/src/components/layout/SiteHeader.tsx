import { Link, useLocation } from 'react-router-dom';
import { LanguageSwitch } from '@/components/layout/LanguageSwitch';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { Button } from '@/components/ui/button';
import { useLogout } from '@/hooks/queries/use-auth';
import { useSession } from '@/hooks/queries/use-session';
import { useLanguage } from '@/hooks/use-language';
import { useScrolled } from '@/hooks/use-scrolled';
import type { MessageKey } from '@/i18n/messages';
import { cn } from '@/lib/utils';

const LINKS: { label: MessageKey; to: string }[] = [
  { label: 'nav.findRental', to: '/search' },
  { label: 'nav.services', to: '/services' },
  { label: 'nav.howItWorks', to: '/how-it-works' },
];

/**
 * Two parts: a utility strip that scrolls away with the page, and a floating glass bar that
 * sticks. The bar takes 50px (strip) of top margin plus its own 58px of height in the flow, which
 * AppLayout pulls back with a negative margin so each page can start at the very top.
 */
export function SiteHeader() {
  const { pathname } = useLocation();
  const { t } = useLanguage();
  const scrolled = useScrolled();
  const { user, isPending } = useSession();
  const { mutate: logout, isPending: isLoggingOut } = useLogout();
  // "Find a rental" is the section both the home page and the search results belong to.
  const isActive = (to: string) => (to === '/search' ? pathname === '/' || pathname.startsWith('/search') : pathname.startsWith(to));

  return (
    <>
      <div className="absolute inset-x-4 top-3 z-20 mx-auto flex max-w-[1280px] items-center justify-between px-4 py-1 text-xs font-medium tracking-[0.01em] md:inset-x-10 md:px-7">
        <div className="flex gap-6">
          <span>{t('nav.forRenters')}</span>
          <span className="text-muted-foreground">{t('nav.forListers')}</span>
        </div>
        <div className="flex items-center gap-2">
          <LanguageSwitch />
          <ThemeToggle />
        </div>
      </div>

      <header
        className={cn(
          'sticky top-3 z-30 mx-auto mt-[50px] flex h-[58px] w-[calc(100%-2rem)] max-w-[1280px] items-center justify-between rounded-full border px-5 backdrop-blur-xl transition-[background-color,box-shadow] duration-700 ease-fluid md:w-[calc(100%-5rem)] md:px-7',
          scrolled
            ? 'border-white/70 bg-background/80 shadow-float dark:border-white/10'
            : 'border-white/70 bg-white/20 shadow-panel dark:border-white/10 dark:bg-black/20',
        )}
      >
        <div className="flex items-center gap-10">
          <Link to="/" className="text-lg font-semibold tracking-tight">
            KHunt
          </Link>
          <nav aria-label={t('nav.main')} className="hidden items-center gap-7 text-sm font-medium md:flex">
            {LINKS.map(({ label, to }) => (
              <Link
                key={to}
                to={to}
                className={cn('transition-colors duration-500 ease-fluid hover:text-primary', isActive(to) ? 'text-primary' : 'text-foreground')}
              >
                {t(label)}
              </Link>
            ))}
          </nav>
        </div>
        <div className="flex items-center gap-5">
          {user ? (
            <>
              <span className="hidden max-w-[140px] truncate text-sm font-medium sm:inline">{user.displayName}</span>
              <Button variant="outline" disabled={isLoggingOut} onClick={() => logout()}>
                {t('nav.logout')}
              </Button>
            </>
          ) : (
            // Nothing while the session is still loading, so a signed-in visitor never sees these flash.
            !isPending && (
              <>
                <Link to="/login" className="text-sm font-medium transition-colors duration-500 ease-fluid hover:text-primary">
                  {t('nav.login')}
                </Link>
                <Button asChild>
                  <Link to="/register">{t('nav.register')}</Link>
                </Button>
              </>
            )
          )}
        </div>
      </header>
    </>
  );
}
