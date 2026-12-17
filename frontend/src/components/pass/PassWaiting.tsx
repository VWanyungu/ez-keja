import { useEffect, useState } from 'react';
import { useLanguage } from '@/hooks/use-language';
import { CHARGE_WAIT_SECONDS } from '@/hooks/queries/use-pass';
import { formatClock, formatKes } from './format';

interface PassWaitingProps {
  amountKes: number;
  /** When the prompt was sent (ms since epoch), so a reload resumes the same countdown. */
  startedAt: number;
  /** Called once when the wait is over and the payment is still pending. */
  onTimeout: () => void;
}

export function PassWaiting({ amountKes, startedAt, onTimeout }: PassWaitingProps) {
  const { t } = useLanguage();
  const [now, setNow] = useState(() => Date.now());
  const remaining = Math.max(0, CHARGE_WAIT_SECONDS - (now - startedAt) / 1000);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (remaining <= 0) onTimeout();
  }, [remaining, onTimeout]);

  return (
    <div className="flex flex-col gap-6">
      <div className="size-12 animate-spin rounded-full border-[3px] border-background border-t-primary motion-reduce:animate-none" aria-hidden />
      {/* The announced part is the instruction; the ticking clock is visual only, so a screen reader is not interrupted every second. */}
      <div role="status" aria-live="polite" aria-label={t('pass.waiting.label')} className="flex flex-col gap-2">
        <h2 className="text-2xl font-semibold leading-8 tracking-[-0.015em]">{t('pass.waiting.title')}</h2>
        <p className="text-base leading-6">{t('pass.waiting.body', { amount: formatKes(amountKes) })}</p>
        <p className="text-sm leading-5 text-muted-foreground">{t('pass.waiting.hint')}</p>
      </div>
      <div aria-hidden className="flex flex-col gap-2">
        <div className="h-1 overflow-hidden rounded-full bg-background">
          <div
            className="h-full origin-left rounded-full bg-primary transition-transform duration-1000 ease-linear"
            style={{ transform: `scaleX(${remaining / CHARGE_WAIT_SECONDS})` }}
          />
        </div>
        <p className="font-mono text-xs text-muted-foreground">{t('pass.waiting.left', { time: formatClock(remaining) })}</p>
      </div>
    </div>
  );
}
