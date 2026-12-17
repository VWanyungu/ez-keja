import { Link } from 'react-router-dom';
import pinUrl from '@/assets/icons/pin.svg';
import { Glyph } from '@/components/buildings/BuildingCard';
import { Locked } from '@/components/shared/Locked';
import { useLanguage } from '@/hooks/use-language';
import { formatMoney } from '@/lib/building-summary';
import { cn } from '@/lib/utils';
import type { PublicSpaceTypePage } from '@/types/building';

interface UnitPriceCardProps {
  unit: PublicSpaceTypePage;
  copied: boolean;
  onCall: () => void;
  onShare: () => void;
  className?: string;
}

// Trailing icon island, nested flush inside the pill's right padding; it drifts on hover.
const island =
  'flex size-10 shrink-0 items-center justify-center rounded-full transition-transform duration-500 ease-fluid group-hover:-translate-y-px group-hover:translate-x-0.5 group-hover:scale-105';

export function UnitPriceCard({ unit, copied, onCall, onShare, className }: UnitPriceCardProps) {
  const { t } = useLanguage();

  return (
    <aside className={cn('flex flex-col gap-6', className)}>
      <div className="flex flex-col gap-3">
        <h1 className="text-[32px] font-semibold leading-10 tracking-tight text-foreground">{unit.name}</h1>
        <p className="flex items-center gap-1.5 text-[15px] leading-6 text-muted-foreground">
          <Glyph src={pinUrl} label="" className="size-3.5 bg-muted-foreground" wrapperClassName="flex" />
          {unit.building.area.name}
        </p>
      </div>

      <p className="flex items-end gap-1.5">
        <span className="text-[34px] font-semibold leading-10 tracking-tight tabular-nums text-foreground">
          {formatMoney(unit.currency.code, unit.rentAmount)}
        </span>
        <span className="pb-1 text-[15px] text-muted-foreground">{t('card.perMonth')}</span>
      </p>

      <div className="flex flex-col gap-2.5">
        {unit.contact && !unit.fullyLet && (
          <button
            type="button"
            onClick={onCall}
            className="group flex w-full items-center justify-between rounded-full bg-primary py-2 pl-6 pr-2 text-sm font-medium text-primary-foreground shadow-cta transition-[transform,background-color] duration-500 ease-fluid hover:bg-primary-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.98]"
          >
            <span>{t('building.call')}</span>
            <span className={cn(island, 'bg-white/15')}>
              <svg viewBox="0 0 22 22" fill="none" className="size-[18px]" aria-hidden>
                <path
                  d="M4.6 3.5h3.2l1.4 3.5-1.9 1.6a10.5 10.5 0 0 0 6.1 6.1l1.6-1.9 3.5 1.4v3.2a1.5 1.5 0 0 1-1.6 1.5C9.7 18.4 3.6 12.3 3.1 5.1A1.5 1.5 0 0 1 4.6 3.5Z"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
          </button>
        )}

        {/* No contact because of the pass (not because the space is fully let): say so and lead to login or the pass. */}
        {!unit.contact && !unit.access.contact && <Locked feature="contact" access={unit.access} variant="panel" />}

        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2.5">
          <Link
            to={`/buildings/${unit.building.id}`}
            className="group flex min-w-0 items-center justify-between rounded-full bg-muted py-1.5 pl-5 pr-1.5 text-sm font-medium text-foreground transition-[transform,background-color] duration-500 ease-fluid hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.98]"
          >
            <span className="truncate">{t('unit.viewBuilding')}</span>
            <span className={cn(island, 'size-8 bg-background')}>
              <svg viewBox="0 0 12 12" fill="none" className="size-3" aria-hidden>
                <path d="M3.5 8.5l5-5M4.5 3.5h4v4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          </Link>

          <button
            type="button"
            onClick={onShare}
            className="flex items-center gap-2 rounded-full bg-muted px-5 py-2.5 text-sm font-medium text-foreground transition-[transform,background-color] duration-500 ease-fluid hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.98]"
          >
            <svg viewBox="0 0 16 16" fill="none" className="size-4" aria-hidden>
              <path
                d="M11.5 5.5a1.75 1.75 0 1 0 0-3.5 1.75 1.75 0 0 0 0 3.5ZM4.5 9.75a1.75 1.75 0 1 0 0-3.5 1.75 1.75 0 0 0 0 3.5ZM11.5 14a1.75 1.75 0 1 0 0-3.5 1.75 1.75 0 0 0 0 3.5ZM6.05 8.88l3.9 2.24M9.95 4.88l-3.9 2.24"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
            </svg>
            {copied ? t('building.copied') : t('building.share')}
          </button>
        </div>
      </div>
    </aside>
  );
}
