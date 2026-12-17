import { Link } from 'react-router-dom';
import { Gate, PageFrame, Section } from '@/components/assisted-search/PageFrame';
import { EmptyState } from '@/components/shared/EmptyState';
import { ReportReviewCard } from '@/components/visits/ReportReviewCard';
import { Button } from '@/components/ui/button';
import { useReportsToReview } from '@/hooks/queries/use-visits';
import { useLanguage } from '@/hooks/use-language';

/** `/agent/vacancy-reports`: caretaker reports to confirm or turn down. */
export default function VisitsReportReviewPage() {
  const { t } = useLanguage();
  const reports = useReportsToReview();
  return (
    <PageFrame
      title={t('visits.review.title')}
      narrow
      actions={
        <Button asChild variant="soft">
          <Link to="/agent/visits">{t('visits.review.back')}</Link>
        </Button>
      }
    >
      <Section>
        <p className="max-w-prose text-[15px] leading-6 text-muted-foreground">{t('visits.review.intro')}</p>
        <Gate query={reports} data={reports.items}>
          {(items) =>
            items.length === 0 ? (
              <EmptyState className="py-8" title={t('visits.review.empty')} />
            ) : (
              <div className="flex flex-col gap-4">
                <ul className="flex flex-col gap-3">
                  {items.map((r) => (
                    <ReportReviewCard key={r.id} report={r} />
                  ))}
                </ul>
                {reports.hasNextPage && (
                  <Button type="button" variant="soft" className="w-fit" disabled={reports.isFetchingNextPage} onClick={() => void reports.fetchNextPage()}>
                    {t('assistedSearch.list.more')}
                  </Button>
                )}
              </div>
            )
          }
        </Gate>
      </Section>
    </PageFrame>
  );
}
