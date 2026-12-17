import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ConfirmedLine } from '@/components/lister/ConfirmedLine';
import { Pill } from '@/components/lister/Pill';
import { VacantStepper } from '@/components/lister/VacantStepper';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { useConfirmVacantCount, useSetVacantCount } from '@/hooks/queries/use-lister';
import { useLanguage } from '@/hooks/use-language';
import { formatMoney, needsConfirming } from '@/lib/lister';
import { cn } from '@/lib/utils';
import type { MyBuildingSpaceType } from '@/types/lister';
import { CheckIcon } from './icons';
import { CELL, ROW_GRID } from './layout';

interface SpaceTypeRowProps {
  spaceType: MyBuildingSpaceType;
  buildingId: string;
  currencyCode: string;
  selected: boolean;
  onSelectedChange: (selected: boolean) => void;
}

/** A small caption that names the column once the table header is gone (under md). */
const Caption = ({ children }: { children: React.ReactNode }) => (
  <span className="mb-1 block text-[10px] font-semibold uppercase leading-4 tracking-[0.2em] text-muted-foreground md:hidden">{children}</span>
);

/** One space type: tick it, step its vacant count, see its rent and freshness, confirm or edit it. */
export function SpaceTypeRow({ spaceType, buildingId, currencyCode, selected, onSelectedChange }: SpaceTypeRowProps) {
  const { t } = useLanguage();
  const setCount = useSetVacantCount();
  const confirm = useConfirmVacantCount();
  // The number moves at once; the saved value takes over when the save (and the refetch behind it) settles.
  const [draft, setDraft] = useState<number | null>(null);
  const count = draft ?? spaceType.vacantCount;
  const busy = setCount.isPending || confirm.isPending;
  const editPath = `/lister/buildings/${buildingId}`;

  const change = (next: number) => {
    setDraft(next);
    setCount.mutate({ spaceTypeId: spaceType.id, vacantCount: next }, { onSettled: () => setDraft(null) });
  };

  const money = (amount: number) => formatMoney(amount, currencyCode).trim();

  return (
    <li className={cn(ROW_GRID, 'items-start rounded-2xl px-5 py-4 transition-colors duration-500 ease-fluid hover:bg-muted/40 md:items-center md:px-5', selected && 'bg-accent/30')}>
      <Checkbox
        checked={selected}
        disabled={count < 1}
        onCheckedChange={(value) => onSelectedChange(value === true)}
        aria-label={t('lister.buildings.table.selectRow', { name: spaceType.name })}
        className="mt-0.5 disabled:opacity-40 md:mt-0"
      />

      <div className={CELL}>
        <p className="text-[15px] font-medium leading-5">{spaceType.name}</p>
        {spaceType.sizeSqm !== null && (
          <p className="mt-1 font-mono text-xs leading-4 text-muted-foreground">{t('lister.buildings.row.size', { size: spaceType.sizeSqm })}</p>
        )}
      </div>

      <div className={CELL}>
        <Caption>{t('lister.vacantNow')}</Caption>
        {count < 1 ? (
          <Pill className="text-[13px]">{t('lister.badge.fullyLet')}</Pill>
        ) : (
          <VacantStepper value={count} onChange={change} disabled={busy} />
        )}
      </div>

      <div className={CELL}>
        <Caption>{t('lister.buildings.table.rentDeposit')}</Caption>
        <p className="text-[15px] font-medium leading-5 tabular-nums">
          {spaceType.rentMode === 'fixed' && spaceType.rentAmount !== null ? money(spaceType.rentAmount) : t('lister.rent.onInterest')}
        </p>
        {spaceType.depositAmount > 0 && (
          <p className="mt-1 font-mono text-xs leading-4 text-muted-foreground tabular-nums">
            {t('lister.deposit', { amount: money(spaceType.depositAmount) })}
          </p>
        )}
      </div>

      <div className={CELL}>
        <Caption>{t('lister.buildings.table.lastConfirmed')}</Caption>
        {count < 1 ? (
          <span className="text-[13px] text-muted-foreground">–</span>
        ) : (
          <ConfirmedLine daysSinceConfirmed={spaceType.daysSinceConfirmed} freshness={spaceType.freshness} />
        )}
      </div>

      <div className={cn(CELL, 'flex flex-wrap items-center gap-2')}>
        {needsConfirming(spaceType) && (
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => confirm.mutate({ spaceTypeId: spaceType.id })}
            className="gap-2 bg-accent text-accent-foreground hover:bg-accent/70"
          >
            {t('lister.stillVacant', { count })}
            <CheckIcon className="size-3" />
          </Button>
        )}
        <Button asChild variant="soft">
          <Link to={editPath} aria-label={t('lister.buildings.row.editLabel', { name: spaceType.name })}>
            {t('lister.buildings.row.edit')}
          </Link>
        </Button>
      </div>
    </li>
  );
}
