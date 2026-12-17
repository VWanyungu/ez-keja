import { cn } from '@/lib/utils';

interface BezelProps {
  children: React.ReactNode;
  className?: string;
  /** Classes for the card's inner wrapper (padding, overflow, layout). */
  innerClassName?: string;
}

/**
 * The lister pages' card: one flat surface with a hairline border, no shadow. `className` sets the outer
 * wrapper and `innerClassName` the surface, kept as two so existing callers do not change.
 */
export function Bezel({ children, className, innerClassName }: BezelProps) {
  return (
    <div className={cn('rounded-[2rem] border bg-card', className)}>
      <div className={cn('rounded-[2rem]', innerClassName)}>{children}</div>
    </div>
  );
}
