import { useState } from 'react';
import { Switch } from '@/components/ui/switch';
import { useSetViewingPriority } from '@/hooks/queries/use-viewing-queue';
import { useLanguage } from '@/hooks/use-language';

interface PriorityToggleProps {
  buildingId: string;
  /** What is known of the flag now (the building does not expose it yet, so the page seeds it from the latest session). */
  initial: boolean;
  /** Only an Azkeja agent or an Admin may change it, after the landlord's agreement outside the system. */
  canEdit: boolean;
}

/** "The landlord agreed that booked hunters go first." Copied to each new session, so it never reorders people already waiting. */
export function PriorityToggle({ buildingId, initial, canEdit }: PriorityToggleProps) {
  const { t } = useLanguage();
  const save = useSetViewingPriority(buildingId);
  const [value, setValue] = useState(initial);
  const [touched, setTouched] = useState(false);
  const shown = touched ? value : initial;

  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p id="priority-label" className="font-medium">
          {t('viewingQueue.priority.title')}
        </p>
        <p className="text-sm leading-5 text-muted-foreground">{canEdit ? t('viewingQueue.priority.body') : t('viewingQueue.priority.readOnly')}</p>
      </div>
      <Switch
        aria-labelledby="priority-label"
        checked={shown}
        disabled={!canEdit || save.isPending}
        onCheckedChange={(next) => {
          setValue(next);
          setTouched(true);
          save.mutate(next, { onError: () => setValue(!next) });
        }}
      />
    </div>
  );
}
