import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/hooks/use-language';
import { cn } from '@/lib/utils';

interface PassNoticeProps {
  /** What the pass unlocks here, e.g. "Booking a viewing needs an Azkeja pass." */
  message: string;
  className?: string;
}

/**
 * The lock shown when the API answers 403 PASS_REQUIRED (only while the pass switch is on). A flat tinted block with a link to the pass page.
 * shortcut: a small local version, because the shared Locked component belongs to the pass package; F5 may swap it for that one.
 */
export function PassNotice({ message, className }: PassNoticeProps) {
  const { t } = useLanguage();
  return (
    <div role="status" className={cn('flex flex-col items-start gap-4 rounded-2xl bg-accent p-5 text-accent-foreground', className)}>
      <p className="text-[15px] leading-6">{message}</p>
      <Button asChild variant="solid" className="px-5 py-2">
        <Link to="/pass">{t('viewingQueue.pass.cta')}</Link>
      </Button>
    </div>
  );
}
