import { useSearchParams } from 'react-router-dom';
import { INPUT } from '@/components/assisted-search/fields';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/hooks/use-language';
import type { Period } from '@/types/earnings';

/** The period lives in the URL (`?from=&to=`), so it survives a refresh and can be shared. */
export function usePeriod(): [Period, (next: Period) => void] {
  const [params, setParams] = useSearchParams();
  const period: Period = { ...(params.get('from') && { from: params.get('from')! }), ...(params.get('to') && { to: params.get('to')! }) };
  return [period, (next) => setParams(Object.fromEntries(Object.entries(next).filter(([, v]) => v)), { replace: true })];
}

export function PeriodFilter({ period, onChange }: { period: Period; onChange: (next: Period) => void }) {
  const { t } = useLanguage();
  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        {t('earnings.from')}
        <input type="date" value={period.from ?? ''} max={period.to} onChange={(e) => onChange({ ...period, from: e.target.value })} className={INPUT} />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        {t('earnings.to')}
        <input type="date" value={period.to ?? ''} min={period.from} onChange={(e) => onChange({ ...period, to: e.target.value })} className={INPUT} />
      </label>
      {(period.from || period.to) && (
        <Button type="button" variant="soft" onClick={() => onChange({})}>
          {t('earnings.clear')}
        </Button>
      )}
    </div>
  );
}
