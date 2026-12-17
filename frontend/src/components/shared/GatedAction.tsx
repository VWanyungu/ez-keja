import { Locked } from '@/components/shared/Locked';
import type { Access, PassFeature } from '@/types/pass';

interface GatedActionProps {
  feature: PassFeature;
  access: Access | undefined;
  /** What the action is called, shown beside the lock link while it is locked. */
  lockedLabel: string;
  /** The real control (a switch, a link), shown when the feature is open to this viewer. */
  children: React.ReactNode;
}

/** A small action that needs the pass: the control itself when open, else its name and a link to log in or get a pass. */
export function GatedAction({ feature, access, lockedLabel, children }: GatedActionProps) {
  if (!access || access[feature]) return <>{children}</>;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1">
      <span className="text-sm text-muted-foreground">{lockedLabel}</span>
      <Locked feature={feature} access={access} variant="link" />
    </span>
  );
}
