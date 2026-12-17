import { Link } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { downloadSummaryCsv } from '@/api/earnings';
import { Facts } from '@/components/assisted-search/AgreementSummary';
import { Notice } from '@/components/assisted-search/fields';
import { Gate, PageFrame, Section } from '@/components/assisted-search/PageFrame';
import { PeriodFilter, usePeriod } from '@/components/earnings/PeriodFilter';
import { EmptyState } from '@/components/shared/EmptyState';
import { Button } from '@/components/ui/button';
import { useEarningsSummary } from '@/hooks/queries/use-earnings';
import { useLanguage } from '@/hooks/use-language';
import { useReportError } from '@/hooks/use-report-error';
import { formatKes } from '@/lib/kes';

function useCsv(period: Parameters<typeof downloadSummaryCsv>[0]) {
  return useMutation({
    mutationFn: () => downloadSummaryCsv(period),
    onSuccess: (blob) => {
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'earnings-report.csv';
      link.click();
      URL.revokeObjectURL(url);
    },
    onError: useReportError(),
  });
}

/** `/admin/earnings`: everyone's earned, reversed, paid and balance for a period, with a CSV. */
export default function EarningsSummaryPage() {
  const { t } = useLanguage();
  const [period, setPeriod] = usePeriod();
  const summary = useEarningsSummary(period);
  const csv = useCsv(period);
  return (
    <PageFrame
      title={t('earnings.admin.title')}
      actions={
        <Button type="button" variant="soft" disabled={csv.isPending} onClick={() => csv.mutate()}>
          {t('earnings.admin.csv')}
        </Button>
      }
    >
      <Notice>{t('earnings.ledgerNote')}</Notice>
      <Section title={t('earnings.admin.period')}>
        <PeriodFilter period={period} onChange={setPeriod} />
        <Gate query={summary} data={summary.data}>
          {(data) => (
            <>
              <Facts
                items={[
                  [t('earnings.earned'), formatKes(data.totals.earnedKes)],
                  [t('earnings.reversed'), formatKes(data.totals.reversedKes)],
                  [t('earnings.paid'), formatKes(data.totals.paidKes)],
                  [t('earnings.admin.owed'), formatKes(data.totals.balanceKes)],
                ]}
              />
              {data.flags.length > 0 && <Notice tone="warning">{t('earnings.admin.flags', { count: data.flags.length })}</Notice>}
            </>
          )}
        </Gate>
      </Section>
      <Section title={t('earnings.admin.people')}>
        <Gate query={summary} data={summary.data?.users}>
          {(users) =>
            users.length === 0 ? (
              <EmptyState className="py-8" title={t('earnings.admin.empty')} />
            ) : (
              <ul className="flex flex-col gap-3">
                {users.map((u) => (
                  <li key={u.userId}>
                    <Link to={`/admin/earnings/${u.userId}`} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 rounded-2xl bg-muted px-5 py-4 transition-colors duration-500 ease-fluid hover:bg-tint">
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <span className="font-medium">{u.displayName ?? t('earnings.admin.unknown')}</span>
                        <span className="text-sm text-muted-foreground">
                          {t('earnings.admin.row', { earned: formatKes(u.earnedKes), reversed: formatKes(u.reversedKes), paid: formatKes(u.paidKes) })}
                        </span>
                      </span>
                      <span className="text-lg font-semibold tabular-nums">{formatKes(u.balanceKes)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )
          }
        </Gate>
      </Section>
    </PageFrame>
  );
}
