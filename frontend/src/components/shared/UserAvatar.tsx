import { cn } from '@/lib/utils';

/**
 * The person's initial in a tinted circle. `GET /me` has no photo URL and there is no avatar upload yet,
 * so this is the only face a profile has; when a photo URL arrives, render it here and keep this as the fallback.
 */
export function UserAvatar({ name, className }: { name: string; className?: string }) {
  return (
    <span aria-hidden className={cn('flex shrink-0 items-center justify-center rounded-full bg-accent font-semibold text-accent-foreground', className)}>
      {name.trim().charAt(0).toUpperCase()}
    </span>
  );
}
