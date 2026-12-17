import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Facts } from '@/components/assisted-search/AgreementSummary';
import { Gate, PageFrame, Section } from '@/components/assisted-search/PageFrame';
import { SearchList } from '@/components/assisted-search/SearchList';
import { StatusText } from '@/components/assisted-search/StatusText';
import { Chip } from '@/components/lister/editor/fields';
import { EmptyState } from '@/components/shared/EmptyState';
import { Button } from '@/components/ui/button';
import type { AdminSearchFilter } from '@/api/assisted-search';
import { useAdminReport, useAdminSearches, useOrphanPayments } from '@/hooks/queries/use-assisted-search';
import { useFormat } from '@/hooks/use-format';
import { useLanguage } from '@/hooks/use-language';
import type { MessageKey } from '@/i18n/messages';
import { formatKes, formatMinutes } from '@/lib/kes';

const TABS = ['unassigned', 'refund', 'disputed', 'overdue', 'unapplied', 'all'] as const;
type Tab = (typeof TABS)[number];

const FILTERS: Record<Exclude<Tab, 'unapplied'>, AdminSearchFilter> = {
  unassigned: { unassigned: true },
  refund: { status: 'refund_pending' },
  disputed: { disputed: true },
  overdue: { overdue: true },
  all: {},
};

function Report() {
  const { t } = useLanguage();
  const report = useAdminReport();
  return (
    <Gate query={report} data={report.data}>
      {(r) => (
        <Facts
          items={[
            [t('assistedSearch.report.gross'), formatKes(r.grossKes)],
            [t('assistedSearch.report.refunded'), formatKes(r.refundedKes)],
            [t('assistedSearch.report.net'), formatKes(r.netKes)],
            [t('assistedSearch.report.minutes'), t('assistedSearch.report.minutesValue', { total: formatMinutes(r.minutesTotal), per: formatMinutes(r.minutesPerSearch) })],
          ]}
        />
      )}
    </Gate>
  );
}

/** Charges that did not settle a search. A failed M-Pesa prompt is in here too: the API cannot tell them apart yet. */
function Unapplied() {
  const { t } = useLanguage();
  const format = useFormat();
  const orphans = useOrphanPayments();
  return (
    <Gate query={orphans} data={orphans.data}>
      {(items) =>
        items.length === 0 ? (
          <EmptyState className="py-8" title={t('assistedSearch.admin.unappliedEmpty')} />
        ) : (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">{t('assistedSearch.admin.unappliedHint')}</p>
            <ul className="flex flex-col gap-3">
              {items.map((o) => (
                <li key={o.chargeId}>
                  <Link to={`/admin/assisted-searches/${o.searchId}`} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-muted px-5 py-4 transition-colors duration-500 ease-fluid hover:bg-tint">
                    <span className="text-sm">{format.dateTime(o.createdAt)}</span>
                    <StatusText status={o.searchStatus} />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )
      }
    </Gate>
  );
}

function Queue({ tab }: { tab: Exclude<Tab, 'unapplied'> }) {
  const { t } = useLanguage();
  const searches = useAdminSearches(FILTERS[tab]);
  return (
    <Gate query={searches} data={searches.items}>
      {(items) => (
        <SearchList
          searches={items}
          hrefFor={(id) => `/admin/assisted-searches/${id}`}
          hasMore={Boolean(searches.hasNextPage)}
          loadingMore={searches.isFetchingNextPage}
          onMore={() => void searches.fetchNextPage()}
          emptyTitle={t('assistedSearch.admin.queueEmpty')}
        />
      )}
    </Gate>
  );
}

/** `/admin/assisted-searches`: what needs Admin now (unassigned, refunds, disputes, late searches, unapplied payments). */
export default function AssistedSearchQueuePage() {
  const { t } = useLanguage();
  const [tab, setTab] = useState<Tab>('unassigned');
  return (
    <PageFrame
      title={t('assistedSearch.admin.title')}
      actions={
        <Button asChild variant="soft">
          <Link to="/admin/assisted-search/settings">{t('assistedSearch.admin.settings')}</Link>
        </Button>
      }
    >
      <Section title={t('assistedSearch.report.title')}>
        <Report />
      </Section>
      <Section title={t('assistedSearch.admin.queue')}>
        <div role="group" aria-label={t('assistedSearch.admin.tabs')} className="flex flex-wrap gap-2">
          {TABS.map((id) => (
            <Chip key={id} selected={tab === id} onClick={() => setTab(id)}>
              {t(`assistedSearch.tab.${id}` as MessageKey)}
            </Chip>
          ))}
        </div>
        {tab === 'unapplied' ? <Unapplied /> : <Queue tab={tab} />}
      </Section>
    </PageFrame>
  );
}
