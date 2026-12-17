import { BuildingIcon, ClockIcon, KeyIcon, ShieldCheckIcon } from '@/components/lister/buildings/icons';
import { useLanguage } from '@/hooks/use-language';
import { summariseBuildings } from '@/lib/lister';
import { cn } from '@/lib/utils';
import type { MyBuilding } from '@/types/lister';

interface StatProps {
  icon: React.ReactNode;
  label: string;
  value: string;
  note?: string;
  valueClassName?: string;
}

function Stat({ icon, label, value, note, valueClassName }: StatProps) {
  return (
    <div className="flex flex-col gap-3 bg-card p-5 md:p-6">
      <div className="flex items-center gap-2.5 text-sm font-medium">
        <span className="flex size-6 items-center justify-center rounded-md bg-muted">{icon}</span>
        {label}
      </div>
      <span className={cn('text-[40px] font-normal leading-none tracking-[-0.03em] tabular-nums', valueClassName)}>{value}</span>
      {note && <span className="text-[13px] leading-5 text-muted-foreground">{note}</span>}
    </div>
  );
}

/** The four numbers at the top of the dashboard. Dashes while the list loads, so the hero keeps its height. */
export function SummaryCards({ buildings }: { buildings: MyBuilding[] | undefined }) {
  const { t } = useLanguage();
  const s = buildings ? summariseBuildings(buildings) : undefined;
  const dash = '–';
  return (
    // gap-px over a border-coloured background draws the dividers whatever the column count.
    <div className="grid grid-cols-1 gap-px overflow-hidden rounded-2xl border bg-border sm:grid-cols-2 lg:grid-cols-4">
      <Stat
        icon={<BuildingIcon />}
        label={t('lister.buildings.summary.buildings')}
        value={s ? String(s.buildings) : dash}
        note={s ? t('lister.buildings.summary.buildingsNote', { verified: s.verified, pending: s.pending }) : dash}
      />
      <Stat
        icon={<KeyIcon />}
        label={t('lister.buildings.summary.vacant')}
        value={s ? String(s.vacantUnits) : dash}
        note={
          s
            ? s.vacantTypes === 1
              ? t('lister.buildings.summary.vacantNoteOne')
              : t('lister.buildings.summary.vacantNoteMany', { count: s.vacantTypes })
            : dash
        }
      />
      <Stat
        icon={<ClockIcon />}
        label={t('lister.buildings.summary.confirming')}
        value={s ? String(s.needConfirming) : dash}
        valueClassName="text-warning"
      />
      <Stat
        icon={<ShieldCheckIcon />}
        label={t('lister.buildings.summary.compliance')}
        value={s ? `${s.compliance}%` : dash}
        valueClassName="text-primary"
      />
    </div>
  );
}
