import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { BuildingThumb } from '@/components/lister/BuildingThumb';
import { PlusIcon } from '@/components/lister/icons';
import { Button, ButtonIcon } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { useLanguage } from '@/hooks/use-language';
import { cn } from '@/lib/utils';
import type { MyBuilding } from '@/types/lister';
import { ArrowUpRightIcon, ChevronUpIcon, PinIcon } from './icons';
import { CELL, ROW_GRID } from './layout';
import { SpaceTypeRow } from './SpaceTypeRow';

interface BuildingCardProps {
  building: MyBuilding;
  areaName: string;
  currencyCode: (currencyId: string) => string;
  selected: ReadonlySet<string>;
  /** Tick or untick several space types at once (the header checkbox) or one (a row). */
  onSelect: (spaceTypeIds: string[], selected: boolean) => void;
}

const HEADING = 'text-[10px] font-semibold uppercase leading-4 tracking-[0.2em] text-muted-foreground';

/** One building: its photo, name, vacant total and actions, over a collapsible table of its space types. */
export function BuildingCard({ building, areaName, currencyCode, selected, onSelect }: BuildingCardProps) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(true);
  const bodyId = useId();
  const editPath = `/lister/buildings/${building.id}`;

  const vacantTypes = building.spaceTypes.filter((s) => s.vacantCount > 0);
  const vacantTotal = vacantTypes.reduce((sum, s) => sum + s.vacantCount, 0);
  const pickable = vacantTypes.map((s) => s.id);
  const picked = pickable.filter((id) => selected.has(id)).length;
  const allPicked = pickable.length > 0 && picked === pickable.length;

  return (
    // One flat surface with a single hairline: no shadow, no nested frame.
    <div className="overflow-hidden rounded-[2rem] border bg-card">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-6 p-6 md:p-8">
        <div className="flex min-w-0 flex-1 basis-80 items-center gap-5 md:gap-6">
          <BuildingThumb photo={building.coverPhoto} name={building.name} className="h-20 w-24 rounded-3xl md:h-24 md:w-32" />
          <div className="flex min-w-0 flex-col gap-3">
            {areaName && (
              <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase leading-4 tracking-[0.16em] text-muted-foreground">
                <PinIcon />
                {areaName}
              </p>
            )}
            <h2 className="text-2xl font-semibold leading-8 tracking-[-0.025em] md:text-[28px]">{building.name}</h2>
          </div>
        </div>

        <div className="flex flex-col md:items-end md:text-right">
          <span className="text-[44px] font-normal leading-none tracking-[-0.03em] tabular-nums">{vacantTotal}</span>
          <span className="mt-2 text-xs text-muted-foreground">
            {vacantTypes.length === 1
              ? t('lister.buildings.card.vacantAcrossOne')
              : t('lister.buildings.card.vacantAcrossMany', { count: vacantTypes.length })}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="solid" size="lg">
            <Link to={editPath}>
              {t('lister.buildings.card.edit')}
              <ButtonIcon>
                <ArrowUpRightIcon />
              </ButtonIcon>
            </Link>
          </Button>
          <Button asChild variant="soft" size="lg">
            <Link to={editPath}>
              {t('lister.buildings.card.addSpaceType')}
              <ButtonIcon className="bg-card">
                <PlusIcon />
              </ButtonIcon>
            </Link>
          </Button>
          {/* Release 2 pages of one building: the lister's viewing queue and its video tours. */}
          <Button asChild variant="soft" size="lg" className="pr-5">
            <Link to={`${editPath}/viewing-sessions`}>{t('viewingQueue.sessions.title')}</Link>
          </Button>
          <Button asChild variant="soft" size="lg" className="pr-5">
            <Link to={`${editPath}/videos`}>{t('videos.manage.title')}</Link>
          </Button>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={bodyId}
            aria-label={t(open ? 'lister.buildings.card.collapse' : 'lister.buildings.card.expand', { name: building.name })}
            onClick={() => setOpen((value) => !value)}
            className="flex size-10 items-center justify-center rounded-full bg-muted text-foreground transition-[transform,background-color] duration-500 ease-fluid hover:bg-tint active:scale-90"
          >
            <ChevronUpIcon className={cn('size-3 transition-transform duration-500 ease-fluid', !open && 'rotate-180')} />
          </button>
        </div>
      </div>

      <div id={bodyId} className={cn('grid transition-[grid-template-rows] duration-500 ease-fluid', open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]')}>
        {/* Collapsed content is hidden from tabbing too; visibility flips after the height has animated. */}
        <div className={cn('min-h-0 overflow-hidden transition-[visibility] duration-500', !open && 'invisible')}>
          {building.spaceTypes.length === 0 ? (
            <p className="px-6 py-8 text-center text-sm text-muted-foreground md:px-8">{t('lister.buildings.card.noSpaceTypes')}</p>
          ) : (
            <>
              <div className={cn(ROW_GRID, 'hidden items-center bg-muted/50 px-8 py-3 md:grid')}>
                <Checkbox
                  checked={allPicked ? true : picked > 0 ? 'indeterminate' : false}
                  disabled={pickable.length === 0}
                  onCheckedChange={(value) => onSelect(pickable, value === true)}
                  aria-label={t('lister.buildings.table.selectAll', { name: building.name })}
                  className="disabled:opacity-40"
                />
                <span className={cn(HEADING, CELL)}>{t('lister.buildings.table.spaceType')}</span>
                <span className={cn(HEADING, CELL)}>{t('lister.vacantNow')}</span>
                <span className={cn(HEADING, CELL)}>{t('lister.buildings.table.rentDeposit')}</span>
                <span className={cn(HEADING, CELL)}>{t('lister.buildings.table.lastConfirmed')}</span>
                <span className={cn(HEADING, CELL)}>{t('lister.buildings.table.actions')}</span>
              </div>
              <ul className="flex flex-col gap-1 p-3">
                {building.spaceTypes.map((spaceType) => (
                  <SpaceTypeRow
                    key={spaceType.id}
                    spaceType={spaceType}
                    buildingId={building.id}
                    currencyCode={currencyCode(spaceType.currencyId)}
                    selected={selected.has(spaceType.id) && spaceType.vacantCount > 0}
                    onSelectedChange={(value) => onSelect([spaceType.id], value)}
                  />
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
