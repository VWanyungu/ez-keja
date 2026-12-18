import { useLanguage } from '@/hooks/use-language';
import { categoryName } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { SpaceCategory } from '@/types/reference';
import type { SearchFilters } from '@/types/search';
import { FilterChip } from './FilterChip';
import { QUICK_FILTERS } from './options';

interface QuickFiltersProps {
  values: SearchFilters;
  onChange: (next: SearchFilters) => void;
  categories: SpaceCategory[];
  /** Wrap onto several lines instead of scrolling sideways (for a card). */
  wrap?: boolean;
}

/** One-tap house types. A chip is the house-type filter, so picking one replaces the other and picking it again clears it. */
export function QuickFilters({ values, onChange, categories, wrap = false }: QuickFiltersProps) {
  const { language, t } = useLanguage();

  return (
    <ul
      className={cn('flex items-center gap-2', wrap ? 'flex-wrap' : 'overflow-x-auto py-1 [scrollbar-width:none]')}
      aria-label={t('quick.label')}
    >
      {QUICK_FILTERS.flatMap(({ code, label }) => {
        const category = categories.find((c) => c.code === code);
        if (!category) return [];
        const selected = values.categoryId === category.id;
        return (
          <li key={code} className="shrink-0">
            <FilterChip selected={selected} onClick={() => onChange({ ...values, categoryId: selected ? undefined : category.id })}>
              {label ? t(label) : categoryName(category, language)}
            </FilterChip>
          </li>
        );
      })}
    </ul>
  );
}
