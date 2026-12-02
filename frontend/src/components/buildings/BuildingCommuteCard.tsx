import { useState } from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useBuildingCommute } from '@/hooks/queries/use-building-detail';
import { useLanguage } from '@/hooks/use-language';
import { formatDistance, formatDuration } from '@/lib/building-summary';
import { cn } from '@/lib/utils';
import type { CommuteMode, CommuteWhen } from '@/types/building';

interface BuildingCommuteCardProps {
  buildingId: string;
  buildingName: string;
  areaName: string;
  location: { latitude: number; longitude: number };
  className?: string;
}

const WHEN_OPTIONS: { id: CommuteWhen; labelKey: 'commute.now' | 'commute.morning' }[] = [
  { id: 'now', labelKey: 'commute.now' },
  { id: 'depart', labelKey: 'commute.morning' },
];

const dropdownTrigger =
  'rounded-xl bg-background px-3 py-2.5 text-sm text-foreground transition-colors duration-300 ease-fluid hover:bg-background/60 focus-visible:ring-2 focus-visible:ring-ring';

const MODES: { id: CommuteMode; labelKey: 'commute.transit' | 'commute.drive' | 'commute.walk' }[] = [
  { id: 'transit', labelKey: 'commute.transit' },
  { id: 'driving', labelKey: 'commute.drive' },
  { id: 'walking', labelKey: 'commute.walk' },
];

export function BuildingCommuteCard({ buildingId, buildingName, areaName, location, className }: BuildingCommuteCardProps) {
  const { t } = useLanguage();
  const [mode, setMode] = useState<CommuteMode>('transit');
  const [when, setWhen] = useState<CommuteWhen>('now');
  const [draftDestination, setDraftDestination] = useState('Upper Hill, Nairobi');
  const [destination, setDestination] = useState('Upper Hill, Nairobi');
  const [editing, setEditing] = useState(false);

  const query = useBuildingCommute(
    destination.trim().length >= 2
      ? {
          buildingId,
          destination,
          mode,
          when,
          time: when === 'depart' ? 'Monday 07:30' : undefined,
        }
      : null,
  );

  const data = query.data;
  const activeResult = data?.available ? data.modes[mode] : undefined;

  const submitDestination = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draftDestination.trim();
    if (cleaned.length < 2) return;
    setDestination(cleaned);
    setEditing(false);
  };

  return (
    // Separation is tonal, not a border: a soft tray, with lighter surfaces for the controls inside it.
    <aside className={cn('flex flex-col gap-5 rounded-[28px] bg-muted/50 p-6', className)}>
      <h2 className="text-lg font-semibold tracking-tight text-foreground">{t('commute.title')}</h2>

      {/* Time and mode */}
      <div className="grid grid-cols-2 gap-2">
        <Select value={when} onValueChange={(value) => setWhen(value as CommuteWhen)}>
          <SelectTrigger aria-label={t('commute.whenLabel')} className={dropdownTrigger}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="start">
            {WHEN_OPTIONS.map((o) => (
              <SelectItem key={o.id} value={o.id}>
                {t(o.labelKey)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={mode} onValueChange={(value) => setMode(value as CommuteMode)}>
          <SelectTrigger aria-label={t('commute.modeLabel')} className={dropdownTrigger}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="start">
            {MODES.map((m) => (
              <SelectItem key={m.id} value={m.id}>
                {t(m.labelKey)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Route timeline */}
      <div className="flex flex-col pt-1">
        <div className="flex items-center gap-3.5 px-2 pb-1.5 pt-2">
          <span className="flex size-7 shrink-0 items-center justify-center">
            <span className="size-4 rounded-full border-4 border-primary bg-background" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-[15px] font-semibold text-foreground">{buildingName}</p>
            <p className="truncate text-[13px] text-muted-foreground">{t('commute.startingPoint', { area: areaName })}</p>
          </div>
        </div>

        <div className="flex items-center gap-3.5 px-2 py-2.5">
          <div className="flex h-16 w-7 shrink-0 flex-col items-center justify-between">
            <span className="w-0.5 flex-1 bg-line" />
            <svg viewBox="0 0 12 12" fill="none" className="my-0.5 size-3 text-muted-foreground" aria-hidden>
              <path d="M3 4.5L6 7.5l3-3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="w-0.5 flex-1 bg-line" />
          </div>

          <div className="min-w-0">
            {query.isFetching ? (
              <span className="inline-flex items-center rounded-lg bg-background px-3 py-1.5 text-xs font-medium text-muted-foreground">
                {t('common.loading')}…
              </span>
            ) : data?.available && activeResult?.available ? (
              <span className="inline-flex items-center gap-2 rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-accent-foreground">
                {formatDuration(activeResult.durationSeconds)} · {formatDistance(activeResult.distanceMeters)}
              </span>
            ) : data?.available === false ? (
              <p className="text-xs leading-5 text-muted-foreground">{data.notice}</p>
            ) : data?.available && activeResult && !activeResult.available ? (
              <p className="text-xs leading-5 text-muted-foreground">{t('commute.modeUnavailable')}</p>
            ) : (
              <p className="text-xs leading-5 text-muted-foreground">{t('commute.prompt')}</p>
            )}
          </div>
        </div>

        {editing ? (
          <form onSubmit={submitDestination} className="flex items-center gap-2 rounded-2xl bg-background p-2.5">
            <input
              type="text"
              value={draftDestination}
              onChange={(e) => setDraftDestination(e.target.value)}
              placeholder={t('commute.destinationPlaceholder')}
              aria-label={t('commute.destinationLabel')}
              className="min-w-0 flex-1 bg-transparent px-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
              autoFocus
            />
            <button
              type="submit"
              className="shrink-0 rounded-xl bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary-dark"
            >
              {t('commute.check')}
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => {
              setDraftDestination(destination);
              setEditing(true);
            }}
            className="flex w-full items-center gap-3.5 rounded-2xl bg-background px-2 py-3 text-left transition-colors duration-300 ease-fluid hover:bg-background/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex size-7 shrink-0 items-center justify-center">
              <span className="flex size-5 items-center justify-center rounded-full border-2 border-foreground">
                <svg viewBox="0 0 12 12" fill="none" className="size-3" aria-hidden>
                  <path d="M6 8.5V3.5M6 3.5L3.5 6M6 3.5L8.5 6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-semibold text-foreground">
                {data?.available ? data.destination.label : destination}
              </p>
              <p className="text-[13px] text-muted-foreground">{t('commute.destinationLabel')}</p>
            </div>
            <span className="pr-2 text-muted-foreground" aria-hidden>
              <svg viewBox="0 0 16 16" fill="none" className="size-4">
                <path d="M11.3 2.7a1.5 1.5 0 0 1 2.1 2.1L5.8 12.4 2.5 13.5l1.1-3.3 7.7-7.5Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
              </svg>
            </span>
          </button>
        )}
      </div>

      <a
        href={`https://www.google.com/maps/search/?api=1&query=${location.latitude},${location.longitude}`}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex w-fit items-center gap-2 text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <svg viewBox="0 0 16 16" fill="none" className="size-4 shrink-0" aria-hidden>
          <path d="M2 4l4-1.5 4 1.5L14 2.5v9.5l-4 1.5-4-1.5L2 13.5V4Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
          <path d="M6 2.5v9.5M10 4v9.5" stroke="currentColor" strokeWidth="1.2" />
        </svg>
        <span>{t('commute.openInMaps')}</span>
        <svg viewBox="0 0 12 12" fill="none" className="size-3 shrink-0" aria-hidden>
          <path d="M3.5 8.5l5-5M4.5 3.5h4v4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </a>
    </aside>
  );
}
