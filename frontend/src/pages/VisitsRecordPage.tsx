import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Notice } from '@/components/assisted-search/fields';
import { Gate, PageFrame, Section } from '@/components/assisted-search/PageFrame';
import { VisitForm } from '@/components/visits/VisitForm';
import { Button } from '@/components/ui/button';
import { usePublicBuilding } from '@/hooks/queries/use-building-detail';
import { useLanguage } from '@/hooks/use-language';
import { formatKes } from '@/lib/kes';
import type { VisitResult } from '@/types/visits';

/** `/agent/visits/:buildingId/new`: photo, a count for every space type, submit. Shows what was earned. */
export default function VisitsRecordPage() {
  const { t } = useLanguage();
  const { buildingId } = useParams();
  const building = usePublicBuilding(buildingId);
  const [result, setResult] = useState<VisitResult | null>(null);

  return (
    <PageFrame
      title={building.data?.name ?? t('visits.record.title')}
      narrow
      actions={
        <Button asChild variant="soft">
          <Link to="/agent/visits">{t('visits.record.back')}</Link>
        </Button>
      }
    >
      {result ? (
        <Section>
          <Notice tone="good">
            <p className="font-medium">{t('visits.record.done')}</p>
            <p>{t('visits.record.earned', { amount: formatKes(result.earnedKes) })}</p>
            <p>{t('visits.record.summary', { changed: result.visit.changedTypes, confirmed: result.visit.confirmedTypes })}</p>
          </Notice>
          <Button asChild variant="solid" className="w-fit">
            <Link to="/agent/visits">{t('visits.record.next')}</Link>
          </Button>
        </Section>
      ) : (
        <Section>
          <Gate query={building} data={building.data}>
            {(data) => <VisitForm key={data.id} buildingId={data.id} spaceTypes={data.spaceTypes} onRecorded={setResult} />}
          </Gate>
        </Section>
      )}
    </PageFrame>
  );
}
