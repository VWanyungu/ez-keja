import { Pill } from '@/components/lister/Pill';
import { EmptyState } from '@/components/shared/EmptyState';
import { Button } from '@/components/ui/button';
import { useAllReports, useRevokeConsent } from '@/hooks/queries/use-visits';
import { useFormat } from '@/hooks/use-format';
import { useLanguage } from '@/hooks/use-language';
import type { MessageKey } from '@/i18n/messages';
import { Gate } from '@/components/assisted-search/PageFrame';

const TONES = { submitted: 'amber', confirmed: 'teal', rejected: 'red' } as const;

/** Every caretaker report. Revoking a building's reward consent stops further rewards there. */
export function AdminReports() {
  const { t } = useLanguage();
  const format = useFormat();
  const reports = useAllReports();
  const revoke = useRevokeConsent();
  return (
    <Gate query={reports} data={reports.items}>
      {(items) =>
        items.length === 0 ? (
          <EmptyState className="py-8" title={t('visits.report.emptyTitle')} />
        ) : (
          <div className="flex flex-col gap-4">
            <ul className="flex flex-col gap-3">
              {items.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-2xl bg-muted px-5 py-4">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="font-medium">
                      {r.buildingName} · {r.spaceTypeName}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {r.reporterName ?? '-'} · {t('visits.review.change', { from: r.oldCount, to: r.newCount })} · {format.date(r.createdAt)}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <Pill tone={TONES[r.status]}>{t(`visits.report.status.${r.status}` as MessageKey)}</Pill>
                    <Button type="button" variant="soft" disabled={revoke.isPending} onClick={() => revoke.mutate(r.buildingId)}>
                      {t('visits.coverage.revoke')}
                    </Button>
                  </div>
                </li>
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
  );
}
