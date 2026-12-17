import { Link } from 'react-router-dom';
import arrowUpRightUrl from '@/assets/icons/arrow-up-right.svg';
import { Button, ButtonIcon } from '@/components/ui/button';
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
    <aside className={cn('flex flex-col items-start justify-between gap-6 rounded-3xl bg-muted p-6 sm:flex-row sm:items-center sm:p-8', className)}>
      <div className="flex max-w-xl flex-col gap-1.5">
        <h2 className="text-xl font-semibold tracking-[-0.01em]">{t('assistedEntry.title')}</h2>
        <p className="text-[15px] leading-6 text-muted-foreground">{t('assistedEntry.body')}</p>
      </div>
      <Button asChild variant="solid" size="lg" className="shrink-0">
        <Link to="/assisted-search">
          {t('assistedEntry.cta')}
          <ButtonIcon>
            <img src={arrowUpRightUrl} alt="" className="size-4" />
          </ButtonIcon>
        </Link>
      </Button>
    </aside>
  );
}
