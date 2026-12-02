import { Bezel } from '@/components/lister/Bezel';
import { useLanguage } from '@/hooks/use-language';
import { summariseBuildings } from '@/lib/lister';
import { cn } from '@/lib/utils';
import type { MyBuilding } from '@/types/lister';

interface StatProps {
  label: string;
  value: string;
  note?: string;
  valueClassName?: string;
}

function Stat({ label, value, note, valueClassName }: StatProps) {
  return (
    <Bezel innerClassName="flex h-full flex-col gap-2 p-5 md:p-6">
      <span className="text-[10px] font-semibold uppercase leading-4 tracking-[0.2em] text-muted-foreground">{label}</span>
      <span className={cn('text-4xl font-semibold leading-none tracking-[-0.03em] tabular-nums md:text-[44px]', valueClassName)}>{value}</span>
      {note && <span className="text-[13px] leading-5 text-muted-foreground">{note}</span>}
    </Bezel>
  );
}

/** The four numbers at the top of the dashboard. Dashes while the list loads, so the hero keeps its height. */
export function SummaryCards({ buildings }: { buildings: MyBuilding[] | undefined }) {
  const { t } = useLanguage();
  const s = buildings ? summariseBuildings(buildings) : undefined;
  const dash = '–';
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Stat
        label={t('lister.buildings.summary.buildings')}
        value={s ? String(s.buildings) : dash}
        note={s ? t('lister.buildings.summary.buildingsNote', { verified: s.verified, pending: s.pending }) : dash}
      />
      <Stat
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
        label={t('lister.buildings.summary.confirming')}
        value={s ? String(s.needConfirming) : dash}
        valueClassName="text-warning"
      />
      <Stat
        label={t('lister.buildings.summary.compliance')}
        value={s ? `${s.compliance}%` : dash}
        valueClassName="text-primary"
      />
    </div>
  );
}
