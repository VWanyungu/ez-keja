import { Chip } from '@/components/lister/editor/fields';
import { useLanguage } from '@/hooks/use-language';
import { formatTime } from '@/lib/datetime';
import type { ViewingSlot } from '@/types/viewing-queue';

interface SlotPickerProps {
  slots: ViewingSlot[];
  /** The chosen slot's `startsAt`, or null. */
  value: string | null;
  onChange: (startsAt: string) => void;
  /** Names the group for screen readers. */
  label: string;
}

/** The slots of one session. A full slot is shown but cannot be chosen. */
export function SlotPicker({ slots, value, onChange, label }: SlotPickerProps) {
  const { language, t } = useLanguage();
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {slots.map((slot) => {
        const full = slot.remaining <= 0;
        return (
          <Chip
            key={slot.startsAt}
            selected={value === slot.startsAt}
            disabled={full}
            onClick={() => onChange(slot.startsAt)}
            aria-label={full ? t('viewingQueue.slot.fullAria', { time: formatTime(slot.startsAt, language) }) : undefined}
            className="min-w-[4.5rem] tabular-nums"
          >
            {formatTime(slot.startsAt, language)}
            {full && <span className="ml-1.5 text-xs font-normal">{t('viewingQueue.slot.full')}</span>}
          </Chip>
        );
      })}
    </div>
  );
}
