import { forwardRef } from 'react';
import { FIELD } from '@/components/lister/editor/fields';
import { cn } from '@/lib/utils';

export const INPUT = cn(FIELD, 'px-3.5 py-3 text-[15px] leading-6');

/** A native select: the right control on a phone, and it takes react-hook-form's `register`. */
export const NativeSelect = forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(({ className, children, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(FIELD, 'w-full appearance-none bg-no-repeat px-3.5 py-3 text-[15px] leading-6 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary', className)}
    {...props}
  >
    {children}
  </select>
));
NativeSelect.displayName = 'NativeSelect';

/** An error line that screen readers announce. */
export const FieldError = ({ children }: { children?: React.ReactNode }) =>
  children ? (
    <p role="alert" className="text-sm text-destructive">
      {children}
    </p>
  ) : null;

/** A quiet, flat callout. Tone only changes the text colour and tint: never a border. */
export function Notice({ tone = 'neutral', children, className }: { tone?: 'neutral' | 'warning' | 'danger' | 'good'; children: React.ReactNode; className?: string }) {
  const tones = { neutral: 'bg-muted text-foreground', warning: 'bg-warning-soft text-warning', danger: 'bg-destructive/10 text-destructive', good: 'bg-accent text-accent-foreground' };
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={cn('rounded-2xl px-5 py-4 text-sm leading-6', tones[tone], className)}>
      {children}
    </div>
  );
}
