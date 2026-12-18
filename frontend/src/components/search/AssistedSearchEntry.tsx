import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/hooks/use-language';
import { cn } from '@/lib/utils';

/**
 * The way into assisted search. `ASSISTED_SEARCH_ENABLED` is not exposed to the browser, so this is always shown to hunters and the
 * page itself says "not available" when the API answers 404 FEATURE_DISABLED. `link` is the low-key form for the search page.
 */
export function AssistedSearchEntry({ variant = 'card', className }: { variant?: 'card' | 'link'; className?: string }) {
  const { t } = useLanguage();

  if (variant === 'link') {
    return (
      <Link to="/assisted-search" className={cn('text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-primary-bright', className)}>
        {t('assistedEntry.link')}
      </Link>
    );
  }

  return (
    // A bold teal banner: faint outlined shapes behind, headline and button at the bottom-left.
    <aside
      className={cn(
        'relative isolate flex min-h-[320px] flex-col justify-end gap-6 overflow-hidden rounded-[32px] bg-primary p-8 text-white sm:min-h-[360px] sm:p-10',
        className,
      )}
    >
      <svg aria-hidden viewBox="0 0 400 320" fill="none" stroke="white" strokeOpacity="0.3" className="pointer-events-none absolute -right-6 top-1/2 -z-10 hidden h-[110%] -translate-y-1/2 sm:block">
        <circle cx="120" cy="210" r="95" />
        <rect x="20" y="30" width="130" height="130" rx="24" transform="rotate(-14 85 95)" />
        <rect x="170" y="40" width="90" height="250" rx="36" transform="rotate(28 215 165)" />
        <rect x="250" y="70" width="110" height="110" rx="26" transform="rotate(45 305 125)" />
        <path d="M300 220l70-25-25 70-14-30z" />
      </svg>
      <div className="flex max-w-xl flex-col gap-3">
        <h2 className="text-3xl font-semibold leading-[1.1] tracking-[-0.02em] sm:text-4xl">{t('assistedEntry.title')}</h2>
        <p className="text-[15px] leading-6 text-white/80">{t('assistedEntry.body')}</p>
      </div>
      <Button asChild size="lg" className="w-fit bg-white py-3 pr-5 text-primary hover:bg-white/90">
        <Link to="/assisted-search">{t('assistedEntry.cta')}</Link>
      </Button>
    </aside>
  );
}
