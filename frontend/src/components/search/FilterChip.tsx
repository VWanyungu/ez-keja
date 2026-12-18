import { cn } from '@/lib/utils';

interface FilterChipProps {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
}

/** A pill that toggles one filter value. */
export function FilterChip({ selected, onClick, children }: FilterChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        'rounded-full px-3.5 py-1.5 text-[13px] font-medium leading-5 transition-colors duration-300 ease-fluid focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        selected ? 'bg-primary text-primary-foreground hover:bg-primary-dark' : 'bg-muted text-foreground hover:bg-tint',
      )}
    >
      {children}
    </button>
  );
}
