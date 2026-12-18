import { useId } from 'react';
import { Switch } from '@/components/ui/switch';
import { useLanguage } from '@/hooks/use-language';
import { cn } from '@/lib/utils';

interface ResultsToolbarProps {
  total?: number;
  showMap: boolean;
  onToggleMap: (show: boolean) => void;
  /** Links shown on the left of the row (the alerts and assisted-search entries). */
  children?: React.ReactNode;
  className?: string;
}

export function ResultsToolbar({ total, showMap, onToggleMap, children, className }: ResultsToolbarProps) {
  const { t } = useLanguage();
  const mapSwitchId = useId();

  const countLabel =
    total === undefined ? null : total === 1 ? t('results.countOne') : t('results.countMany', { total });

  return (
    <div className={cn('flex flex-wrap items-center justify-between gap-x-8 gap-y-3', className)}>
      {children}
      <div className="ml-auto flex items-center gap-5">
        {countLabel && <span className="text-sm font-medium tabular-nums text-muted-foreground">{countLabel}</span>}
        <div className="hidden items-center gap-2.5 lg:flex">
          <label htmlFor={mapSwitchId} className="cursor-pointer select-none text-sm font-medium text-foreground">
            {t('map.toggle')}
          </label>
          <Switch id={mapSwitchId} checked={showMap} onCheckedChange={onToggleMap} />
        </div>
      </div>
    </div>
  );
}
