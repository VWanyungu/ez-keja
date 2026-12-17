import { Facts } from '@/components/assisted-search/AgreementSummary';
import { Gate, PageFrame, Section } from '@/components/assisted-search/PageFrame';
import { AdminReports } from '@/components/visits/AdminReports';
import { CoverageTable } from '@/components/visits/CoverageTable';
import { SpotChecks } from '@/components/visits/SpotChecks';
import { useCoverage, useSpotCheckSample } from '@/hooks/queries/use-visits';
import { useLanguage } from '@/hooks/use-language';

/** `/admin/visits`: weekly visit coverage and assignment, the spot-check sample, and caretaker reports. */
export default function VisitsCoveragePage() {
  const { t } = useLanguage();
  const coverage = useCoverage();
  const sample = useSpotCheckSample();
  return (
    <PageFrame title={t('visits.coverage.title')}>
      <Section title={t('visits.coverage.heading')}>
        <Gate query={coverage} data={coverage.data}>
          {(data) => (
            <>
              <Facts
                items={[
                  [t('visits.coverage.total'), String(data.totalBuildings)],
                  [t('visits.coverage.visited'), String(data.visitedLast7Days)],
                  [t('visits.coverage.percent'), `${Math.round(data.percentVisitedLast7Days)}%`],
                ]}
              />
              <CoverageTable rows={data.buildings} />
            </>
          )}
        </Gate>
      </Section>
      <Section title={t('visits.spot.title')}>
        <Gate query={sample} data={sample.data}>
          {(data) => <SpotChecks items={data.items} percent={data.percent} />}
        </Gate>
      </Section>
      <Section title={t('visits.coverage.reports')}>
        <AdminReports />
      </Section>
    </PageFrame>
  );
}
