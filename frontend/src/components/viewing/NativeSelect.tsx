import { forwardRef } from 'react';
import { FIELD } from '@/components/lister/editor/fields';
import { cn } from '@/lib/utils';

/** A native select in the editor's tinted-fill style: it works well on phones and with a keyboard, and takes react-hook-form's `register`. */
export const NativeSelect = forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(({ className, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(
      FIELD,
      'w-full px-3.5 py-3 text-[15px] leading-6 transition-colors duration-300 ease-fluid focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary disabled:opacity-50',
      className,
    )}
    {...props}
  />
));
NativeSelect.displayName = 'NativeSelect';

/** The same fill for single-line inputs (numbers, dates, text) next to a `Field`. */
export const FieldInput = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      FIELD,
      'w-full px-3.5 py-3 text-[15px] leading-6 transition-colors duration-300 ease-fluid placeholder:text-subtle focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary disabled:opacity-50',
      className,
    )}
    {...props}
  />
));
FieldInput.displayName = 'FieldInput';
