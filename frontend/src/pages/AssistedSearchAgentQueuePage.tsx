import { useState } from 'react';
import { CapacityMeter } from '@/components/assisted-search/CapacityMeter';
import { Chip } from '@/components/lister/editor/fields';
import { Gate, PageFrame, Section } from '@/components/assisted-search/PageFrame';
import { SearchList } from '@/components/assisted-search/SearchList';
import { useAgentSearches } from '@/hooks/queries/use-assisted-search';
import { useLanguage } from '@/hooks/use-language';
import type { MessageKey } from '@/i18n/messages';
import type { AssistedStatus } from '@/types/assisted-search';

const FILTERS: Array<AssistedStatus | 'all'> = ['all', 'assigned', 'searching', 'viewings_arranged', 'refund_pending', 'completed'];

/** `/agent/assisted-searches`: the agent's searches and how loaded they are. */
export default function AssistedSearchAgentQueuePage() {
  const { t } = useLanguage();
  const [filter, setFilter] = useState<AssistedStatus | 'all'>('all');
  const searches = useAgentSearches(filter === 'all' ? undefined : filter);

  return (
    <PageFrame title={t('assistedSearch.agent.title')}>
      <Section title={t('assistedSearch.capacity.title')}>
        <CapacityMeter />
      </Section>
      <Section title={t('assistedSearch.agent.queue')}>
        <div role="group" aria-label={t('assistedSearch.agent.filter')} className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <Chip key={f} selected={filter === f} onClick={() => setFilter(f)}>
              {f === 'all' ? t('assistedSearch.filter.all') : t(`assistedSearch.status.${f}` as MessageKey)}
            </Chip>
          ))}
        </div>
        <Gate query={searches} data={searches.items}>
          {(items) => (
            <SearchList
              searches={items}
              hrefFor={(id) => `/agent/assisted-searches/${id}`}
              hasMore={Boolean(searches.hasNextPage)}
              loadingMore={searches.isFetchingNextPage}
              onMore={() => void searches.fetchNextPage()}
              emptyTitle={t('assistedSearch.agent.empty')}
            />
          )}
        </Gate>
      </Section>
    </PageFrame>
  );
}
