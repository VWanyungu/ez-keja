import clockUrl from '@/assets/icons/clock.svg';
import { Pill } from '@/components/lister/Pill';
import { useLanguage } from '@/hooks/use-language';
import { cn } from '@/lib/utils';
import type { Freshness } from '@/types/lister';

interface ConfirmedLineProps {
  daysSinceConfirmed: number;
  freshness: Freshness;
  className?: string;
}

/** "● Confirmed 3 days ago", with a "May be outdated" note underneath once the freshness window has passed. */
export function ConfirmedLine({ daysSinceConfirmed, freshness, className }: ConfirmedLineProps) {
  const { t } = useLanguage();
  const outdated = freshness === 'may_be_outdated';
  const label =
    daysSinceConfirmed <= 0
      ? t('lister.confirmedToday')
      : daysSinceConfirmed === 1
        ? t('lister.confirmedDay')
        : t('lister.confirmedDays', { count: daysSinceConfirmed });
  return (
    <div className={cn('flex flex-col items-start gap-1.5', className)}>
      <span className="flex items-center gap-2 text-[13px] leading-5">
        <span aria-hidden className={cn('size-1.5 rounded-full', outdated ? 'bg-warning' : 'bg-primary')} />
        {label}
      </span>
      {outdated && (
        <Pill tone="amber" icon={clockUrl}>
          {t('lister.badge.outdated')}
        </Pill>
      )}
    </div>
  );
}
