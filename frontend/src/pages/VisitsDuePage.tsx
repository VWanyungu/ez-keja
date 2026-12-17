import { Link } from 'react-router-dom';
import { Gate, PageFrame, Section } from '@/components/assisted-search/PageFrame';
import { DueList } from '@/components/visits/DueList';
import { Button } from '@/components/ui/button';
import { useDueVisits } from '@/hooks/queries/use-visits';
import { useLanguage } from '@/hooks/use-language';

/** `/agent/visits`: the buildings an agent looks after, and which are due for the weekly visit. */
export default function VisitsDuePage() {
  const { t } = useLanguage();
  const due = useDueVisits();
  return (
    <PageFrame
      title={t('visits.due.title')}
      narrow
      actions={
        <Button asChild variant="soft">
          <Link to="/agent/vacancy-reports">{t('visits.due.reports')}</Link>
        </Button>
      }
    >
      <Section>
        <p className="max-w-prose text-[15px] leading-6 text-muted-foreground">{t('visits.due.intro')}</p>
        <Gate query={due} data={due.data}>
          {(buildings) => <DueList buildings={buildings} />}
        </Gate>
      </Section>
    </PageFrame>
  );
}
