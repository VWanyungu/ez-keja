import { forwardRef, useId } from 'react';
import { cn } from '@/lib/utils';

/** Fields on the editor are tinted fills, not outlined boxes; an invalid one turns a faint red. */
export const FIELD = 'rounded-xl border-0 bg-muted aria-[invalid=true]:bg-destructive/10';
export const SELECT_TRIGGER = 'rounded-xl bg-muted px-3.5 py-3 text-[15px] font-normal leading-6 focus-visible:ring-1 focus-visible:ring-primary';

interface FieldProps {
  label: string;
  hint?: string;
  error?: string;
  className?: string;
  children: (id: string) => React.ReactNode;
}

/** A label above a control, with its error (or a quiet hint) underneath. */
export function Field({ label, hint, error, className, children }: FieldProps) {
  const id = useId();
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children(id)}
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : (
        hint && <p className="text-xs leading-5 text-muted-foreground">{hint}</p>
      )}
    </div>
  );
}

/** A forwardRef, so react-hook-form's `register` can reach the element. */
export const TextArea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(
        FIELD,
        'min-h-[104px] w-full resize-y px-3.5 py-3 text-[15px] leading-6 transition-colors duration-300 ease-fluid placeholder:text-subtle focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary',
        className,
      )}
      {...props}
    />
  ),
);
TextArea.displayName = 'TextArea';

interface ChipProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  selected: boolean;
}

/** A pill the lister toggles: Agent / Landlord, a category, Show rent / Rent on interest. */
export function Chip({ selected, className, ...props }: ChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cn(
        'rounded-full px-4 py-2 text-sm font-medium transition-[transform,background-color,color] duration-500 ease-fluid focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50',
        selected ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground/80 hover:bg-tint',
        className,
      )}
      {...props}
    />
  );
}

interface SectionHeaderProps {
  title: string;
  /** On the right of the title, e.g. "Add space type". */
  action?: React.ReactNode;
}

/** The header of a Bezel section: the title and one line of help. */
export function SectionHeader({ title, action }: SectionHeaderProps) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-3">
        <h2 className="text-[28px] font-semibold leading-9 tracking-[-0.02em]">{title}</h2>
      </div>
      {action}
    </header>
  );
}

/** A quiet line for the parts of the editor that need a saved building first. */
export function SaveFirstNote({ children }: { children: React.ReactNode }) {
  return <p className="rounded-2xl bg-muted/60 px-5 py-4 text-sm leading-6 text-muted-foreground">{children}</p>;
}
