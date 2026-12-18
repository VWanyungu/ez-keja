import { Link } from 'react-router-dom';
import { AssistedSearchEntry } from '@/components/search/AssistedSearchEntry';
import { GatedAction } from '@/components/shared/GatedAction';
import { useLanguage } from '@/hooks/use-language';
import type { Access } from '@/types/pass';

/** Two quiet links on the results toolbar row: vacancy alerts (pass holders; others see the lock) and the way into assisted search. */
export function SearchExtras({ access }: { access: Access | undefined }) {
  const { t } = useLanguage();
  return (
    <nav aria-label={t('search.extras')} className="flex flex-wrap items-center gap-x-8 gap-y-2">
      <GatedAction feature="vacancies" access={access} lockedLabel={t('search.alertsLocked')}>
        <Link to="/alerts" className="text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-primary-bright">
          {t('search.alerts')}
        </Link>
      </GatedAction>
      <AssistedSearchEntry variant="link" />
    </nav>
  );
}
