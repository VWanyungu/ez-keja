import { Input } from '@/components/ui/input';
import { useLanguage } from '@/hooks/use-language';
import { cn } from '@/lib/utils';
import type { MessageKey } from '@/i18n/messages';
import { SearchIcon } from './icons';
import type { BuildingFilter } from './filters';

const CHIPS: Array<{ value: BuildingFilter; label: MessageKey }> = [
  { value: 'all', label: 'lister.buildings.filter.all' },
  { value: 'confirming', label: 'lister.buildings.filter.confirming' },
  { value: 'let', label: 'lister.buildings.filter.fullyLet' },
];

interface BuildingsToolbarProps {
  filter: BuildingFilter;
  counts: Record<BuildingFilter, number>;
  onFilterChange: (filter: BuildingFilter) => void;
  query: string;
  onQueryChange: (query: string) => void;
}

/** The filter chips on the left, the search box on the right. Both live in the URL (the board owns that). */
export function BuildingsToolbar({ filter, counts, onFilterChange, query, onQueryChange }: BuildingsToolbarProps) {
  const { t } = useLanguage();
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div role="group" aria-label={t('lister.buildings.filter.label')} className="flex max-w-full flex-wrap gap-2">
        {CHIPS.map((chip) => {
          const active = filter === chip.value;
          return (
            <button
              key={chip.value}
              type="button"
              aria-pressed={active}
              onClick={() => onFilterChange(chip.value)}
              className={cn(
                'flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-[transform,background-color,color] duration-500 ease-fluid active:scale-[0.97]',
                active ? 'bg-accent text-accent-foreground' : 'bg-muted text-foreground/80 hover:bg-tint',
              )}
            >
              {t(chip.label)}
              <span className="tabular-nums">{counts[chip.value]}</span>
            </button>
          );
        })}
      </div>
      <div className="relative w-full sm:w-72">
        <SearchIcon className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder={t('lister.buildings.search')}
          aria-label={t('lister.buildings.search')}
          className="rounded-full border-0 bg-muted py-2.5 pl-10 text-sm"
        />
      </div>
    </div>
  );
}
