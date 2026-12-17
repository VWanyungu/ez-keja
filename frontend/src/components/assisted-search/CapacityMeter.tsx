import { Notice } from '@/components/assisted-search/fields';
import { useCapacity } from '@/hooks/queries/use-assisted-search';
import { useLanguage } from '@/hooks/use-language';
import { formatMinutes } from '@/lib/kes';
import { cn } from '@/lib/utils';
import { Gate } from './PageFrame';

function Meter({ label, value, max, text }: { label: string; value: number; max: number; text: string }) {
  const ratio = max > 0 ? Math.min(value / max, 1) : 0;
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-medium">{label}</span>
        <span className="text-muted-foreground">{text}</span>
      </div>
      <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-valuetext={text} className="h-2 overflow-hidden rounded-full bg-muted">
        <div style={{ transform: `scaleX(${ratio})` }} className={cn('h-full origin-left rounded-full transition-transform duration-700 ease-fluid motion-reduce:transition-none', ratio >= 1 ? 'bg-warning' : 'bg-primary')} />
      </div>
    </div>
  );
}

/** The agent's load: open searches against the cap, and minutes logged this week against theirs. */
export function CapacityMeter() {
  const { t } = useLanguage();
  const capacity = useCapacity();
  return (
    <Gate query={capacity} data={capacity.data}>
      {(c) =>
        c.enabled ? (
          <div className="flex flex-col gap-5 sm:flex-row sm:gap-10">
            <Meter label={t('assistedSearch.capacity.open')} value={c.open} max={c.maxOpen} text={t('assistedSearch.capacity.of', { value: c.open, max: c.maxOpen })} />
            <Meter label={t('assistedSearch.capacity.minutes')} value={c.minutesThisWeek} max={c.weeklyMinutesCap} text={`${formatMinutes(c.minutesThisWeek)} / ${formatMinutes(c.weeklyMinutesCap)}`} />
          </div>
        ) : (
          <Notice tone="warning">{t('assistedSearch.capacity.off')}</Notice>
        )
      }
    </Gate>
  );
}
