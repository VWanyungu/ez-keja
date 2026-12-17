import { useLanguage } from '@/hooks/use-language';
import { labelFor } from '@/lib/api-errors';
import { cn } from '@/lib/utils';
import type { QueuePosition } from '@/types/viewing-queue';

interface QueueCardProps {
  position: QueuePosition;
  className?: string;
}

/** The hunter's place in a viewing queue: position, how many are ahead, and whether the booking counts as priority. Never shows other names. */
export function QueueCard({ position, className }: QueueCardProps) {
  const { t } = useLanguage();
  const { status } = position;

  let headline: string;
  let detail: string | null = null;
  if (status === 'waiting' && position.position !== null) {
    headline = position.position === 1 ? t('viewingQueue.queue.next') : t('viewingQueue.queue.position', { position: position.position });
    detail = position.ahead === 1 ? t('viewingQueue.queue.aheadOne') : t('viewingQueue.queue.ahead', { count: position.ahead ?? 0 });
  } else if (status === 'waiting') {
    // Booked but not yet at the building: the maintainer marks arrival, so there is no place in line to show yet.
    headline = t('viewingQueue.queue.notArrived');
    detail = t('viewingQueue.queue.notArrivedBody');
  } else {
    headline = labelFor(t, 'viewingQueue.queue.status', status);
  }

  return (
    <div role="status" className={cn('flex flex-col gap-1.5 rounded-2xl bg-accent p-5 text-accent-foreground', className)}>
      <p className="text-xs font-semibold uppercase tracking-[0.12em]">{t('viewingQueue.queue.title')}</p>
      <p className="text-2xl font-semibold leading-8 tracking-[-0.02em]">{headline}</p>
      {detail && <p className="text-sm leading-5">{detail}</p>}
      {status === 'waiting' && (
        <p className="text-sm leading-5">{position.priority ? t('viewingQueue.queue.priorityYes') : t('viewingQueue.queue.priorityNo')}</p>
      )}
    </div>
  );
}
