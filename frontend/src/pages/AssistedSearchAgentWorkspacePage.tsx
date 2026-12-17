import { Link, useParams } from 'react-router-dom';
import { AddCandidateForm } from '@/components/assisted-search/AddCandidateForm';
import { AgentCandidates } from '@/components/assisted-search/AgentCandidates';
import { AgentViewings } from '@/components/assisted-search/AgentViewings';
import { RequirementsFacts } from '@/components/assisted-search/AgreementSummary';
import { Notice } from '@/components/assisted-search/fields';
import { OutcomeForm } from '@/components/assisted-search/OutcomeForm';
import { Gate, PageFrame, Section } from '@/components/assisted-search/PageFrame';
import { StatusText } from '@/components/assisted-search/StatusText';
import { TimeLog } from '@/components/assisted-search/TimeLog';
import { Button } from '@/components/ui/button';
import { useAgentSearch, useStartSearch } from '@/hooks/queries/use-assisted-search';
import { useFormat } from '@/hooks/use-format';
import { useLanguage } from '@/hooks/use-language';
import type { AgentSearchDetail } from '@/types/assisted-search';

function Workspace({ search }: { search: AgentSearchDetail }) {
  const { t } = useLanguage();
  const format = useFormat();
  const start = useStartSearch(search.id);
  const working = ['searching', 'viewings_arranged'].includes(search.status);
  const open = working || search.status === 'assigned';

  return (
    <>
      <Section>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <StatusText status={search.status} />
          {search.dueAt && <span className="text-sm text-muted-foreground">{t('assistedSearch.agent.due', { date: format.date(search.dueAt) })}</span>}
        </div>
        {search.status === 'assigned' && (
          <div className="flex flex-col gap-3">
            <p className="max-w-prose text-[15px] leading-6 text-muted-foreground">{t('assistedSearch.agent.startBody')}</p>
            <Button type="button" variant="solid" className="w-fit" disabled={start.isPending} onClick={() => start.mutate(undefined)}>
              {t('assistedSearch.agent.start')}
            </Button>
          </div>
        )}
        {search.status === 'refund_pending' && <Notice tone="warning">{t('assistedSearch.agent.refundPending')}</Notice>}
        {['completed', 'refunded', 'cancelled'].includes(search.status) && <Notice>{t('assistedSearch.agent.closed')}</Notice>}
        {search.outcomeSummary && <p className="whitespace-pre-line text-[15px] leading-6">{search.outcomeSummary}</p>}
      </Section>

      <Section title={t('assistedSearch.agent.requirements')}>
        <RequirementsFacts requirements={search.requirements} agreement={search.agreement} />
      </Section>

      <Section title={t('assistedSearch.agent.hunter')}>
        <p className="font-medium">{search.hunter.displayName}</p>
        {search.hunter.email || search.hunter.phone ? (
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-[15px]">
            {search.hunter.email && (
              <a className="font-medium text-accent-foreground hover:underline" href={`mailto:${search.hunter.email}`}>
                {search.hunter.email}
              </a>
            )}
            {search.hunter.phone && (
              <a className="font-medium text-accent-foreground hover:underline" href={`tel:${search.hunter.phone}`}>
                {search.hunter.phone}
              </a>
            )}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{t('assistedSearch.agent.contactHidden')}</p>
        )}
        {open && <p className="text-xs text-muted-foreground">{t('assistedSearch.agent.contactNote')}</p>}
      </Section>

      <Section title={t('assistedSearch.candidate.heading')}>
        <AgentCandidates searchId={search.id} candidates={search.candidates} editable={working} />
        {working && <AddCandidateForm searchId={search.id} />}
      </Section>

      <Section title={t('assistedSearch.viewing.title')}>
        <AgentViewings search={search} editable={working} />
      </Section>

      <Section title={t('assistedSearch.time.title')}>
        <TimeLog searchId={search.id} entries={search.timeEntries} editable={working || search.status === 'assigned'} />
      </Section>

      {working && (
        <Section title={t('assistedSearch.outcome.title')}>
          <OutcomeForm searchId={search.id} />
        </Section>
      )}
    </>
  );
}

/** `/agent/assisted-searches/:searchId`: everything the agent does on one search. */
export default function AssistedSearchAgentWorkspacePage() {
  const { t } = useLanguage();
  const { searchId } = useParams();
  const search = useAgentSearch(searchId);
  const area = search.data?.requirements;
  return (
    <PageFrame
      title={area ? `${area.areaName} · ${area.spaceCategoryName}` : t('assistedSearch.agent.workspace')}
      narrow
      actions={
        <Button asChild variant="soft">
          <Link to="/agent/assisted-searches">{t('assistedSearch.agent.backToQueue')}</Link>
        </Button>
      }
    >
      <Gate query={search} data={search.data}>
        {(data) => <Workspace search={data} />}
      </Gate>
    </PageFrame>
  );
}
