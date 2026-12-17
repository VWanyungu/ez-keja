import { forwardRef, useId } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

/** The small caps label that sits on the top edge of a field, notched into its border (Figma "LabelNotch"). */
export function NotchLabel({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={cn(
        'pointer-events-none absolute -top-2 left-[11px] z-10 bg-background px-1 text-[11px] font-semibold uppercase leading-4 tracking-[0.06em] text-foreground',
        className,
      )}
      {...props}
    />
  );
}

interface FormFieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  /** Quiet help text under the field; the error replaces it. */
  hint?: string;
}

/** A notched-label input with its error under it, wired for screen readers. Works with react-hook-form's `register`. */
export const FormField = forwardRef<HTMLInputElement, FormFieldProps>(({ label, error, hint, className, ...props }, ref) => {
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  return (
    <div className={className}>
      <div className="relative">
        <NotchLabel htmlFor={id}>{label}</NotchLabel>
        <Input
          id={id}
          ref={ref}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : hint ? hintId : undefined}
          {...props}
        />
      </div>
      {error && (
        <p id={errorId} role="alert" className="mt-1.5 text-xs text-destructive">
          {error}
        </p>
      )}
      {!error && hint && (
        <p id={hintId} className="mt-1.5 text-xs text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
});
FormField.displayName = 'FormField';
