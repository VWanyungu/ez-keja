import { cn } from '@/lib/utils';

interface BezelProps {
  children: React.ReactNode;
  className?: string;
  /** Classes for the card itself (padding, overflow, layout). */
  innerClassName?: string;
}

/**
 * The lister pages' card: one raised surface with a soft ambient shadow. No border, ring or second
 * frame; depth comes from the shadow and a faint top highlight. `className` sets the outer
 * wrapper and `innerClassName` the surface, kept as two so existing callers do not change.
 */
export function Bezel({ children, className, innerClassName }: BezelProps) {
  return (
    <div className={cn('rounded-[2rem] bg-card shadow-float', className)}>
      <div className={cn('rounded-[2rem] shadow-[inset_0_1px_0_hsl(0_0%_100%/0.7)] dark:shadow-[inset_0_1px_0_hsl(0_0%_100%/0.05)]', innerClassName)}>{children}</div>
    </div>
  );
}
