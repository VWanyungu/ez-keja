import { useState } from 'react';
import { AdsPageShell } from '@/components/ads/AdsPageShell';
import { Chip, Field } from '@/components/lister/editor/fields';
import { Bezel } from '@/components/lister/Bezel';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorState } from '@/components/shared/ErrorState';
import { LoadingState } from '@/components/shared/LoadingState';
import { Reveal } from '@/components/shared/Reveal';
import { Button } from '@/components/ui/button';
import { FieldInput } from '@/components/viewing/NativeSelect';
import { useAdReport } from '@/hooks/queries/use-ads';
import { useLanguage } from '@/hooks/use-language';
import { reportToCsv } from '@/lib/ads';
import { labelFor } from '@/lib/api-errors';
import type { AdReportType } from '@/types/ads';

const TYPES: AdReportType[] = ['campaign', 'placement', 'provider'];
const number = new Intl.NumberFormat('en-US');

/**
 * Delivery report per campaign, featured placement or provider for a date range (30 days by default), with a CSV download. Impressions
 * are counted when the server hands an item out, so they mean "served", not "seen". Subjects with no activity show zeros.
 */
export default function AdReportPage() {
  const { t } = useLanguage();
  const [type, setType] = useState<AdReportType>('campaign');
  const [range, setRange] = useState<{ from: string; to: string }>({ from: '', to: '' });
  const report = useAdReport({ type, from: range.from || undefined, to: range.to || undefined });

  const download = () => {
    if (!report.data) return;
    const url = URL.createObjectURL(new Blob([reportToCsv(report.data.rows)], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `ads-${type}-${report.data.from}-${report.data.to}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AdsPageShell title={t('ads.report.title')}>
      <div className="flex flex-wrap items-end gap-4">
        <div role="group" aria-label={t('ads.report.type')} className="flex flex-wrap gap-2">
          {TYPES.map((tp) => (
            <Chip key={tp} selected={type === tp} onClick={() => setType(tp)}>
              {t(`ads.report.types.${tp}` as const)}
            </Chip>
          ))}
        </div>
        <Field label={t('ads.report.from')} className="w-44">{(id) => <FieldInput id={id} type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} />}</Field>
        <Field label={t('ads.report.to')} className="w-44">{(id) => <FieldInput id={id} type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} />}</Field>
      </div>
      <Reveal>
        <Bezel innerClassName="flex flex-col gap-5 p-6 md:p-8">
          {report.isPending ? (
            <LoadingState />
          ) : report.isError ? (
            <ErrorState onRetry={() => void report.refetch()} />
          ) : report.data.rows.length === 0 ? (
            <EmptyState title={t('ads.report.emptyTitle')} description={t('ads.report.emptyBody')} />
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">{t('ads.report.range', { from: report.data.from, to: report.data.to })}</p>
                <Button variant="soft" className="px-5 py-2" onClick={download}>
                  {t('ads.report.csv')}
                </Button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[34rem] text-left text-[15px]">
                  <thead className="text-xs uppercase tracking-[0.08em] text-muted-foreground">
                    <tr>
                      <th scope="col" className="py-2 pr-4 font-semibold">{t('ads.report.name')}</th>
                      <th scope="col" className="px-4 py-2 text-right font-semibold">{t('ads.report.impressions')}</th>
                      <th scope="col" className="px-4 py-2 text-right font-semibold">{t('ads.report.clicks')}</th>
                      <th scope="col" className="px-4 py-2 text-right font-semibold">{t('ads.report.phoneTaps')}</th>
                      <th scope="col" className="py-2 pl-4 text-right font-semibold">{t('ads.report.ctr')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {report.data.rows.map((row) => (
                      <tr key={row.id}>
                        <th scope="row" className="py-3 pr-4 font-medium">
                          {row.name}
                          <span className="block text-xs font-normal text-muted-foreground">{labelFor(t, 'ads.status', row.status)}</span>
                        </th>
                        <td className="px-4 py-3 text-right tabular-nums">{number.format(row.impressions)}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{number.format(row.clicks)}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{number.format(row.phoneTaps)}</td>
                        <td className="py-3 pl-4 text-right tabular-nums">{row.ctrPercent === null ? '–' : `${row.ctrPercent}%`}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="font-semibold">
                      <th scope="row" className="pt-3 pr-4">{t('ads.report.total')}</th>
                      <td className="px-4 pt-3 text-right tabular-nums">{number.format(report.data.totals.impressions)}</td>
                      <td className="px-4 pt-3 text-right tabular-nums">{number.format(report.data.totals.clicks)}</td>
                      <td className="px-4 pt-3 text-right tabular-nums">{number.format(report.data.totals.phoneTaps)}</td>
                      <td className="pt-3 pl-4" />
                    </tr>
                  </tfoot>
                </table>
              </div>
              <p className="text-xs leading-5 text-muted-foreground">{t('ads.report.servedNote')}</p>
            </>
          )}
        </Bezel>
      </Reveal>
    </AdsPageShell>
  );
}
