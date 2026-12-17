import { useState } from 'react';
import { FileLinkButton } from '@/components/assisted-search/FileLinkButton';
import { ReasonForm } from '@/components/assisted-search/ReasonForm';
import { Pill } from '@/components/lister/Pill';
import { EmptyState } from '@/components/shared/EmptyState';
import { Button } from '@/components/ui/button';
import { useRejectVisit, useSpotCheck } from '@/hooks/queries/use-visits';
import { useFormat } from '@/hooks/use-format';
import { useLanguage } from '@/hooks/use-language';
import type { AdminVisit } from '@/types/visits';

function VisitCard({ visit }: { visit: AdminVisit }) {
  const { t } = useLanguage();
  const format = useFormat();
  const spot = useSpotCheck();
  const reject = useRejectVisit();
  const [rejecting, setRejecting] = useState(false);
  const decided = visit.spotResult !== null || visit.status === 'rejected';

  return (
    <li className="flex flex-col gap-3 rounded-2xl bg-muted p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <h3 className="text-lg font-medium leading-6 tracking-tight">{visit.buildingName}</h3>
        {visit.status === 'rejected' ? <Pill tone="red">{t('visits.spot.rejected')}</Pill> : visit.spotResult ? <Pill tone={visit.spotResult === 'ok' ? 'teal' : 'red'}>{t(visit.spotResult === 'ok' ? 'visits.spot.ok' : 'visits.spot.failed')}</Pill> : null}
      </div>
      <p className="text-sm text-muted-foreground">
        {visit.agentName ?? '-'} · {format.dateTime(visit.visitedAt)} · {t('visits.spot.counts', { confirmed: visit.confirmedTypes, changed: visit.changedTypes })}
      </p>
      {visit.note && <p className="text-sm">{visit.note}</p>}
      {rejecting ? (
        <ReasonForm label="visits.spot.rejectReason" submitLabel="visits.spot.reject" pending={reject.isPending} onCancel={() => setRejecting(false)} onSubmit={(reason) => reject.mutate({ id: visit.id, reason }, { onSuccess: () => setRejecting(false) })} />
      ) : (
        <div className="flex flex-wrap gap-3">
          <FileLinkButton fileId={visit.photoFileId} label={t('visits.spot.photo')} />
          {!decided && (
            <>
              <Button type="button" variant="solid" disabled={spot.isPending} onClick={() => spot.mutate({ id: visit.id, result: 'ok' })}>
                {t('visits.spot.markOk')}
              </Button>
              <Button type="button" variant="soft" disabled={spot.isPending} onClick={() => spot.mutate({ id: visit.id, result: 'failed' })}>
                {t('visits.spot.markFailed')}
              </Button>
            </>
          )}
          {visit.status === 'recorded' && (
            <Button type="button" variant="soft" onClick={() => setRejecting(true)}>
              {t('visits.spot.reject')}
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

/** A sample of recent visits for Admin to look at the photo of, and a way to turn a visit down (its reward is reversed by the API). */
export function SpotChecks({ items, percent }: { items: AdminVisit[]; percent: number }) {
  const { t } = useLanguage();
  if (items.length === 0) return <EmptyState className="py-8" title={t('visits.spot.empty')} />;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">{t('visits.spot.hint', { percent })}</p>
      <ul className="flex flex-col gap-3">
        {items.map((v) => (
          <VisitCard key={v.id} visit={v} />
        ))}
      </ul>
    </div>
  );
}
