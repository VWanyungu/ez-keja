import { ListerHero } from '@/components/lister/ListerHero';
import { Bezel } from '@/components/lister/Bezel';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorState } from '@/components/shared/ErrorState';
import { LoadingState } from '@/components/shared/LoadingState';
import { Reveal } from '@/components/shared/Reveal';
import { isFeatureOff } from '@/hooks/queries/use-assisted-search';
import { useLanguage } from '@/hooks/use-language';
import { useErrorMessage } from '@/hooks/use-report-error';
import { cn } from '@/lib/utils';

interface PageFrameProps {
  title: React.ReactNode;
  actions?: React.ReactNode;
  /** `narrow` is for single-column forms. */
  narrow?: boolean;
  children: React.ReactNode;
}

/** Every release 2 agent, hunter and admin page: the lister hero, then a centred column. */
export function PageFrame({ title, actions, narrow = false, children }: PageFrameProps) {
  return (
    <>
      <ListerHero title={title} actions={actions} />
      <div className="px-4 pb-24 md:px-10 lg:px-20">
        <div className={cn('mx-auto flex flex-col gap-6', narrow ? 'max-w-[760px]' : 'max-w-[1280px]')}>{children}</div>
      </div>
    </>
  );
}

/** A flat card with a title: the one container the F2 pages use. No nested borders. */
export function Section({ title, aside, children, className }: { title?: string; aside?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <Reveal>
      <Bezel innerClassName={cn('flex flex-col gap-5 p-6 sm:p-8', className)}>
        {(title || aside) && (
          <header className="flex flex-wrap items-center justify-between gap-3">
            {title && <h2 className="text-2xl font-semibold leading-8 tracking-[-0.02em]">{title}</h2>}
            {aside}
          </header>
        )}
        {children}
      </Bezel>
    </Reveal>
  );
}

export function NotAvailable() {
  const { t } = useLanguage();
  return <EmptyState title={t('assistedSearch.unavailable.title')} description={t('assistedSearch.unavailable.body')} />;
}

interface GateProps<T> {
  /** Any query result (plain or paged). */
  query: { isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown };
  /** What the render prop gets: `query.data`, or `query.items` for a paged list. */
  data: T | undefined;
  children: (data: T) => React.ReactNode;
}

/** Loading, error (with retry) and "feature switched off" for one query; the render prop runs only once there is data. */
export function Gate<T>({ query, data, children }: GateProps<T>) {
  const message = useErrorMessage();
  if (query.isError) return isFeatureOff(query.error) ? <NotAvailable /> : <ErrorState message={message(query.error)} onRetry={() => void query.refetch()} />;
  if (query.isPending || data === undefined) return <LoadingState />;
  return <>{children(data)}</>;
}
