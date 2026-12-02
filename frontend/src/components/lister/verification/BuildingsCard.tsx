import { Link } from 'react-router-dom';
import { Bezel } from '@/components/lister/Bezel';
import { BuildingThumb } from '@/components/lister/BuildingThumb';
import { buildingCase, buildingState, needsEvidence, useFormatDay, type Target } from '@/components/lister/verification/cases';
import { ArrowUpRightIcon, PinIcon } from '@/components/lister/verification/icons';
import { StatusPill } from '@/components/lister/verification/StatusPill';
import { Button, ButtonIcon } from '@/components/ui/button';
import { useLanguage } from '@/hooks/use-language';
import { cn } from '@/lib/utils';
import type { MyBuilding, VerificationCase } from '@/types/lister';

interface BuildingRowProps {
  building: MyBuilding;
  areaName: string | undefined;
  verification: VerificationCase | undefined;
  selected: boolean;
  onSelect: (target: Target) => void;
}

function BuildingRow({ building, areaName, verification, selected, onSelect }: BuildingRowProps) {
  const { t } = useLanguage();
  const formatDay = useFormatDay();
  const state = buildingState(verification, building);
  const count = building.spaceTypes.length;
  const detail = building.status === 'draft' ? t('lister.verification.draft') : count === 1 ? t('lister.verification.spaceTypesOne') : t('lister.verification.spaceTypes', { count });
  const note =
    state === 'pending' && verification
      ? { text: t('lister.verification.submittedOn', { date: formatDay(verification.submittedAt) }), red: false }
      : (state === 'rejected' || state === 'revoked') && verification?.reason
        ? { text: verification.reason, red: true }
        : null;

  return (
    <li className={cn('flex flex-col gap-4 px-6 py-5 transition-colors duration-500 ease-fluid sm:flex-row sm:items-center sm:gap-5 sm:px-10', selected && 'bg-accent/40')}>
      <div className="flex min-w-0 flex-1 items-start gap-4 sm:gap-5">
        <BuildingThumb photo={building.coverPhoto} name={building.name} className="h-20 w-24 rounded-2xl" />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <h3 className="truncate text-lg font-semibold leading-6 tracking-[-0.01em]">{building.name}</h3>
          <p className="flex items-center gap-1.5 text-[13px] leading-5 text-muted-foreground">
            <PinIcon className="size-3.5 shrink-0" />
            <span className="truncate">{[areaName, detail].filter(Boolean).join(' · ')}</span>
          </p>
          {note && (
            <p className={cn('mt-1 w-fit max-w-md rounded-2xl px-3.5 py-2.5 text-[13px] leading-5', note.red ? 'bg-destructive/10 text-destructive' : 'bg-muted text-foreground')}>
              {note.text}
            </p>
          )}
        </div>
      </div>
      <div className="flex items-center gap-3 pl-[7.25rem] sm:pl-0">
        <StatusPill state={state} building />
        {state === 'approved' && (
          <Button variant="soft" size="lg" asChild>
            <Link to={`/lister/buildings/${building.id}`}>
              {t('lister.verification.view')}
              <ButtonIcon className="bg-foreground/5">
                <ArrowUpRightIcon />
              </ButtonIcon>
            </Link>
          </Button>
        )}
        {needsEvidence(state) && (
          <Button variant="solid" size="lg" onClick={() => onSelect({ type: 'building', buildingId: building.id })} aria-pressed={selected}>
            {state === 'none' ? t('lister.verification.submitEvidence') : t('lister.verification.resubmit')}
            <ButtonIcon>
              <ArrowUpRightIcon />
            </ButtonIcon>
          </Button>
        )}
      </div>
    </li>
  );
}

interface BuildingsCardProps {
  buildings: MyBuilding[];
  cases: VerificationCase[];
  areaNames: Map<string, string>;
  selectedId: string | undefined;
  onSelect: (target: Target) => void;
}

/** Step 2: one row per building, joined with its latest verification case. */
export function BuildingsCard({ buildings, cases, areaNames, selectedId, onSelect }: BuildingsCardProps) {
  const { t } = useLanguage();
  return (
    <Bezel innerClassName="overflow-hidden pb-2">
      <div className="flex flex-col gap-3 px-6 pb-6 pt-6 sm:px-10 sm:pt-10">
        <h2 className="text-[28px] font-semibold leading-tight tracking-[-0.02em]">{t('lister.verification.step2Title')}</h2>
      </div>
      {buildings.length === 0 ? (
        <p className="px-6 py-10 text-center text-sm text-muted-foreground sm:px-10">{t('lister.verification.noBuildings')}</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {buildings.map((b) => (
            <BuildingRow
              key={b.id}
              building={b}
              areaName={areaNames.get(b.areaId)}
              verification={buildingCase(cases, b.id)}
              selected={selectedId === b.id}
              onSelect={onSelect}
            />
          ))}
        </ul>
      )}
    </Bezel>
  );
}
