import { useLanguage } from '@/hooks/use-language';
import { cn } from '@/lib/utils';
import { MinusIcon, PlusIcon } from './icons';

interface VacantStepperProps {
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  /** Fully let space types cannot go lower; the lister marks them Fully let on purpose. */
  min?: number;
  className?: string;
}

const STEP = 'flex size-7 items-center justify-center rounded-full bg-muted text-foreground transition-[transform,background-color] duration-500 ease-fluid hover:bg-tint active:scale-90 disabled:pointer-events-none disabled:opacity-40';

/** The − 2 + control for a space type's vacant count. Controlled: the caller decides when a change is saved. */
export function VacantStepper({ value, onChange, disabled, min = 0, className }: VacantStepperProps) {
  const { t } = useLanguage();
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <button type="button" aria-label={t('lister.stepper.decrease')} disabled={disabled || value <= min} onClick={() => onChange(value - 1)} className={STEP}>
        <MinusIcon />
      </button>
      <span aria-live="polite" className="min-w-[1.25rem] text-center text-lg font-semibold tracking-tight tabular-nums">
        {value}
      </span>
      <button type="button" aria-label={t('lister.stepper.increase')} disabled={disabled} onClick={() => onChange(value + 1)} className={STEP}>
        <PlusIcon />
      </button>
    </div>
  );
}
