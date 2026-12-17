import { Link, useParams } from 'react-router-dom';
import { RequirementsFacts } from '@/components/assisted-search/AgreementSummary';
import { HunterActions } from '@/components/assisted-search/HunterActions';
import { HunterCandidates } from '@/components/assisted-search/HunterCandidates';
import { OutcomeBanner } from '@/components/assisted-search/OutcomeBanner';
import { Gate, PageFrame, Section } from '@/components/assisted-search/PageFrame';
import { PaymentPanel } from '@/components/assisted-search/PaymentPanel';
import { SearchTimeline } from '@/components/assisted-search/SearchTimeline';
import { StatusText } from '@/components/assisted-search/StatusText';
import { CancelViewingButton, ViewingsList } from '@/components/assisted-search/ViewingsList';
import { Button } from '@/components/ui/button';
import { useCancelMyViewing, useMySearch } from '@/hooks/queries/use-assisted-search';
import { useFormat } from '@/hooks/use-format';
import { useLanguage } from '@/hooks/use-language';
import type { MessageKey } from '@/i18n/messages';
import type { AssistedSearchDetail } from '@/types/assisted-search';

function Detail({ search, refresh }: { search: AssistedSearchDetail; refresh: () => void }) {
  const { t } = useLanguage();
  const format = useFormat();
  const cancelViewing = useCancelMyViewing(search.id);
  const working = ['assigned', 'searching', 'viewings_arranged'].includes(search.status);
  const showCandidates = search.candidates.length > 0 || working;

  return (
    <>
      <Section>
        <div className="flex flex-col gap-3">
          <StatusText status={search.status} />
          <h2 className="text-3xl font-semibold leading-9 tracking-[-0.02em]">{t(`assistedSearch.headline.${search.status}` as MessageKey)}</h2>
          <p className="max-w-prose text-[15px] leading-6 text-muted-foreground">{t(`assistedSearch.body.${search.status}` as MessageKey)}</p>
        </div>
        {search.agent?.displayName && working && (
          <p className="text-[15px]">
            {t('assistedSearch.detail.agent', { name: search.agent.displayName })}
            {search.dueAt && <span className="text-muted-foreground"> · {t('assistedSearch.detail.until', { date: format.date(search.dueAt) })}</span>}
          </p>
        )}
        <SearchTimeline status={search.status} />
        <OutcomeBanner search={search} />
        {search.status === 'draft' && (
          <Button asChild variant="solid" className="w-fit">
            <Link to="/assisted-search">{t('assistedSearch.detail.continue')}</Link>
          </Button>
        )}
        <HunterActions search={search} />
      </Section>

      {search.status === 'awaiting_payment' && (
        <Section title={t('assistedSearch.pay.title')}>
          <PaymentPanel search={search} onSent={refresh} />
        </Section>
      )}

      {showCandidates && (
        <Section title={t('assistedSearch.candidate.heading')}>
          <HunterCandidates candidates={search.candidates} />
        </Section>
      )}

      {search.viewings.length > 0 && (
        <Section title={t('assistedSearch.viewing.title')}>
          <ViewingsList
            viewings={search.viewings}
            candidates={search.candidates}
            actions={(v) => v.status === 'scheduled' && <CancelViewingButton pending={cancelViewing.isPending} onClick={() => cancelViewing.mutate(v.id)} />}
          />
        </Section>
      )}

      <Section title={t('assistedSearch.detail.requirements')}>
        <RequirementsFacts requirements={search.requirements} agreement={search.agreement} />
      </Section>
    </>
  );
}

/** `/assisted-search/:searchId`: one search by status. Polls while the M-Pesa prompt is open. */
export default function AssistedSearchDetailPage() {
  const { t } = useLanguage();
  const { searchId } = useParams();
  const search = useMySearch(searchId);
  return (
    <PageFrame title={t('assistedSearch.detail.title')} narrow actions={<Button asChild variant="soft"><Link to="/assisted-search">{t('assistedSearch.detail.back')}</Link></Button>}>
      <Gate query={search} data={search.data}>
        {(data) => <Detail search={data} refresh={() => void search.refetch()} />}
      </Gate>
    </PageFrame>
  );
}
