import { Pill } from '@/components/lister/Pill';
import { ConfirmedLine } from '@/components/lister/ConfirmedLine';
import { VacantStepper } from '@/components/lister/VacantStepper';
import { ArrowUpRightIcon, CheckIcon } from '@/components/lister/reminders/icons';
import { Button, ButtonIcon } from '@/components/ui/button';
import { useLanguage } from '@/hooks/use-language';
import { cn } from '@/lib/utils';
import type { MyBuildingSpaceType } from '@/types/lister';

interface ReminderRowProps {
  spaceType: MyBuildingSpaceType;
  /** The stepper's value: what the lister has dialled in, confirmed or not. */
  count: number;
  /** Confirmed in this visit: the tile turns tinted and offers Undo. */
  confirmed: boolean;
  busy: boolean;
  onCountChange: (count: number) => void;
  onConfirm: () => void;
  onFullyLet: () => void;
  onUndo: () => void;
}

/** One outdated space type: its count to adjust, then Still N vacant, or Now fully let. */
export function ReminderRow({ spaceType, count, confirmed, busy, onCountChange, onConfirm, onFullyLet, onUndo }: ReminderRowProps) {
  const { t } = useLanguage();
  return (
    <li
      className={cn(
        'flex flex-wrap items-center justify-between gap-x-6 gap-y-4 rounded-3xl p-5 transition-colors duration-500 ease-fluid',
        confirmed ? 'bg-accent' : 'bg-muted/70',
      )}
    >
      <div className="flex min-w-0 flex-col gap-2">
        <h3 className="text-sm font-medium">{spaceType.name}</h3>
        {confirmed ? (
          <span className="flex items-center gap-2 text-[13px] leading-5">
            <span aria-hidden className="size-1.5 rounded-full bg-primary" />
            {t('lister.reminders.confirmedJustNow')}
          </span>
        ) : (
          // The Figma tile has no "May be outdated" chip: the page is already about outdated rows, so show the plain line.
          <ConfirmedLine daysSinceConfirmed={spaceType.daysSinceConfirmed} freshness="fresh" />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="flex flex-col items-center gap-2.5">
          <VacantStepper
            value={count}
            min={1}
            onChange={onCountChange}
            disabled={confirmed || busy}
            className="rounded-full bg-card p-1 shadow-panel"
          />
          <span className="text-[10px] font-medium uppercase leading-3 tracking-[0.2em] text-muted-foreground">{t('lister.vacantNow')}</span>
        </div>
        {confirmed ? (
          <div className="flex items-center gap-4">
            <Pill tone="teal" className="gap-1.5 text-[13px]">
              <CheckIcon />
              {t('lister.confirmed')}
            </Pill>
            {/* Local only: the API has no undo, so this just puts the row back among the ones still to confirm. */}
            <button
              type="button"
              onClick={onUndo}
              disabled={busy}
              className="rounded-full px-1 text-sm text-muted-foreground transition-colors duration-500 ease-fluid hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              {t('lister.reminders.undo')}
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="solid" disabled={busy} onClick={onConfirm} className="h-10 gap-3 py-0 pl-4 pr-1.5 text-[13px]">
              {t('lister.stillVacant', { count })}
              <ButtonIcon className="size-7">
                <CheckIcon />
              </ButtonIcon>
            </Button>
            <Button variant="soft" disabled={busy} onClick={onFullyLet} className="h-10 gap-3 py-0 pl-4 pr-1.5 text-[13px]">
              {t('lister.reminders.nowFullyLet')}
              <ButtonIcon className="size-7 bg-accent text-accent-foreground">
                <ArrowUpRightIcon className="size-2.5" />
              </ButtonIcon>
            </Button>
          </div>
        )}
      </div>
    </li>
  );
}
