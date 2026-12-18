import { cn } from '@/lib/utils';
import type { Area, SpaceCategory } from '@/types/reference';
import type { SearchFilters } from '@/types/search';
import { SearchFields } from './SearchFields';

interface SearchPanelProps {
  values: SearchFilters;
  /** Called on every change: the panel has no submit button. */
  onChange: (next: SearchFilters) => void;
  areas: Area[];
  categories: SpaceCategory[];
  className?: string;
}

/** The home page's search card: one surface in the same grey as the search bar; the soft ambient shadow does the lifting. */
export function SearchPanel({ values, onChange, areas, categories, className }: SearchPanelProps) {
  return (
    <div className={cn('overflow-hidden rounded-3xl bg-muted shadow-float', className)}>
      <SearchFields values={values} onChange={onChange} areas={areas} categories={categories} />
    </div>
  );
}
