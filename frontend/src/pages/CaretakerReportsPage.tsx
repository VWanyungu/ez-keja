import { Notice } from '@/components/assisted-search/fields';
import { Gate, PageFrame, Section } from '@/components/assisted-search/PageFrame';
import { Pill } from '@/components/lister/Pill';
import { EmptyState } from '@/components/shared/EmptyState';
import { LoadingState } from '@/components/shared/LoadingState';
import { ReportForm } from '@/components/visits/ReportForm';
import { Button } from '@/components/ui/button';
import { useMyBuildings } from '@/hooks/queries/use-lister';
import { useAgentType, useMyReports } from '@/hooks/queries/use-visits';
import { useFormat } from '@/hooks/use-format';
import { useLanguage } from '@/hooks/use-language';
import type { MessageKey } from '@/i18n/messages';
import type { VacancyReport } from '@/types/visits';

const TONES = { submitted: 'amber', confirmed: 'teal', rejected: 'red' } as const;

function History({ reports }: { reports: VacancyReport[] }) {
  const { t } = useLanguage();
  const format = useFormat();
  if (reports.length === 0) return <EmptyState className="py-6" title={t('visits.report.emptyTitle')} description={t('visits.report.emptyBody')} />;
  return (
    <ul className="flex flex-col gap-3">
      {reports.map((r) => (
        <li key={r.id} className="flex flex-col gap-1 rounded-2xl bg-muted px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <span className="font-medium">
              {r.buildingName} · {r.spaceTypeName}
            </span>
            <Pill tone={TONES[r.status]}>{t(`visits.report.status.${r.status}` as MessageKey)}</Pill>
          </div>
          <span className="text-sm text-muted-foreground">
            {t('visits.review.change', { from: r.oldCount, to: r.newCount })} · {format.date(r.createdAt)}
          </span>
          {r.decisionNote && <span className="text-sm">{r.decisionNote}</span>}
        </li>
      ))}
    </ul>
  );
}

/** `/caretaker/vacancy-reports`: report a vacancy and follow its review. Caretakers only. */
export default function CaretakerReportsPage() {
  const { t } = useLanguage();
  const { agentType, isPending } = useAgentType();
  const buildings = useMyBuildings();
  const reports = useMyReports();

  if (isPending) return <LoadingState fullPage />;
  if (agentType !== 'caretaker') {
    return (
      <PageFrame title={t('visits.report.title')} narrow>
        <Section>
          <Notice>{t('visits.report.caretakersOnly')}</Notice>
        </Section>
      </PageFrame>
    );
  }
  return (
    <PageFrame title={t('visits.report.title')} narrow>
      <Section title={t('visits.report.new')}>
        <p className="max-w-prose text-[15px] leading-6 text-muted-foreground">{t('visits.report.intro')}</p>
        <Gate query={buildings} data={buildings.data}>
          {(list) => (list.length === 0 ? <Notice>{t('visits.report.noBuildings')}</Notice> : <ReportForm buildings={list} />)}
        </Gate>
      </Section>
      <Section title={t('visits.report.history')}>
        <Gate query={reports} data={reports.items}>
          {(items) => (
            <div className="flex flex-col gap-4">
              <History reports={items} />
              {reports.hasNextPage && (
                <Button type="button" variant="soft" className="w-fit" disabled={reports.isFetchingNextPage} onClick={() => void reports.fetchNextPage()}>
                  {t('assistedSearch.list.more')}
                </Button>
              )}
            </div>
          )}
        </Gate>
      </Section>
    </PageFrame>
  );
}
