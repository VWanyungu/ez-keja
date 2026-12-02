import { cn } from '@/lib/utils';

const TONES = {
  teal: 'text-accent-foreground',
  amber: 'text-warning',
  neutral: 'text-muted-foreground',
  red: 'text-destructive',
} as const;

export interface PillProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: keyof typeof TONES;
  /** URL of a small leading icon (an imported SVG). */
  icon?: string;
}

/**
 * Status as plain coloured text (Verified, Pending, May be outdated). It used to be a filled chip;
 * the lister pages carry no badges, so the name is kept and only the look changed.
 */
export function Pill({ tone = 'neutral', icon, className, children, ...props }: PillProps) {
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium leading-4', TONES[tone], className)} {...props}>
      {icon && <img src={icon} alt="" className="size-3.5" />}
      {children}
    </span>
  );
}
