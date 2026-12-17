import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '@/api/client';
import { Notice } from '@/components/assisted-search/fields';
import { ReasonForm } from '@/components/assisted-search/ReasonForm';
import { Pill } from '@/components/lister/Pill';
import { Button } from '@/components/ui/button';
import { useDecideReport } from '@/hooks/queries/use-visits';
import { useFormat } from '@/hooks/use-format';
import { useLanguage } from '@/hooks/use-language';
import type { VacancyReport } from '@/types/visits';

/** A caretaker's report waiting for an agent: genuine (the reward is recorded) or not. A reward needs the landlord's consent on file. */
export function ReportReviewCard({ report }: { report: VacancyReport }) {
  const { t } = useLanguage();
  const format = useFormat();
  const decide = useDecideReport();
  const [open, setOpen] = useState<'genuine' | 'rejected' | null>(null);
  const missingConsent = decide.error instanceof ApiError && decide.error.code === 'LANDLORD_REWARD_CONSENT_MISSING';

  return (
    <li className="flex flex-col gap-3 rounded-2xl bg-muted p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <h3 className="text-lg font-medium leading-6 tracking-tight">
          {report.buildingName} · {report.spaceTypeName}
        </h3>
        {report.rewardEligible ? <Pill tone="teal">{t('visits.review.eligible')}</Pill> : <Pill>{t('visits.review.notEligible')}</Pill>}
      </div>
      <p className="text-sm text-muted-foreground">
        {t('visits.review.change', { from: report.oldCount, to: report.newCount })} · {report.reporterName ?? t('visits.review.unknown')} · {format.dateTime(report.createdAt)}
      </p>
      {report.note && <p className="whitespace-pre-line text-sm">{report.note}</p>}
      {missingConsent && (
        <Notice tone="warning">
          {t('visits.review.needConsent')}{' '}
          <Link className="font-medium underline" to={`/agent/buildings/${report.buildingId}/reward-consent`}>
            {t('visits.review.recordConsent')}
          </Link>
        </Notice>
      )}
      {open ? (
        <ReasonForm
          label="visits.review.note"
          submitLabel={open === 'genuine' ? 'visits.review.confirm' : 'visits.review.reject'}
          optional
          pending={decide.isPending}
          onCancel={() => setOpen(null)}
          onSubmit={(note) => decide.mutate({ id: report.id, genuine: open === 'genuine', ...(note && { note }) }, { onSuccess: () => setOpen(null), onError: () => setOpen(null) })}
        />
      ) : (
        <div className="flex flex-wrap gap-3">
          <Button type="button" variant="solid" onClick={() => setOpen('genuine')}>
            {t('visits.review.genuine')}
          </Button>
          <Button type="button" variant="soft" onClick={() => setOpen('rejected')}>
            {t('visits.review.notGenuine')}
          </Button>
        </div>
      )}
    </li>
  );
}
