import { Link, useNavigate, useParams } from 'react-router-dom';
import { PageFrame, Section } from '@/components/assisted-search/PageFrame';
import { ConsentForm } from '@/components/visits/ConsentForm';
import { Button } from '@/components/ui/button';
import { usePublicBuilding } from '@/hooks/queries/use-building-detail';
import { useLanguage } from '@/hooks/use-language';

/** `/agent/buildings/:buildingId/reward-consent`: record that the landlord agreed to reward caretakers' vacancy reports. */
export default function VisitsRewardConsentPage() {
  const { t } = useLanguage();
  const { buildingId = '' } = useParams();
  const navigate = useNavigate();
  const building = usePublicBuilding(buildingId);
  return (
    <PageFrame
      title={building.data?.name ?? t('visits.consent.title')}
      narrow
      actions={
        <Button asChild variant="soft">
          <Link to="/agent/vacancy-reports">{t('visits.review.back')}</Link>
        </Button>
      }
    >
      <Section title={t('visits.consent.title')}>
        <ConsentForm buildingId={buildingId} onRecorded={() => navigate('/agent/vacancy-reports')} />
      </Section>
    </PageFrame>
  );
}
