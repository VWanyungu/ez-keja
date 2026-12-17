import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/hooks/use-language';
import type { MessageKey } from '@/i18n/messages';
import { formatDate } from './format';
import { AlertIcon, CheckIcon, ClockIcon } from './icons';

function Frame({ icon, title, children, actions }: { icon: React.ReactNode; title: string; children?: React.ReactNode; actions: React.ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-5">
      <span className="flex size-12 items-center justify-center rounded-full bg-background text-accent-foreground">{icon}</span>
      <div role="status" className="flex flex-col gap-2">
        <h2 className="text-2xl font-semibold leading-8 tracking-[-0.015em]">{title}</h2>
        {children}
      </div>
      <div className="flex flex-wrap gap-3">{actions}</div>
    </div>
  );
}

interface PassSuccessProps {
  expiresAt: string | null | undefined;
  receipt: string | null | undefined;
  returnTo: string;
}

export function PassSuccess({ expiresAt, receipt, returnTo }: PassSuccessProps) {
  const { t, language } = useLanguage();
  return (
    <Frame
      icon={<CheckIcon className="size-6" />}
      title={t('pass.success.title')}
      actions={
        <>
          <Button asChild variant="solid" className="px-5 py-3">
            <Link to={returnTo}>{t('pass.success.continue')}</Link>
          </Button>
          <Button asChild variant="ghost" className="px-5 py-3">
            <Link to="/account">{t('pass.success.myPass')}</Link>
          </Button>
        </>
      }
    >
      {expiresAt && <p className="text-base leading-6">{t('pass.success.body', { date: formatDate(expiresAt, language) })}</p>}
      {receipt && <p className="font-mono text-xs text-muted-foreground">{t('pass.success.receipt', { receipt })}</p>}
    </Frame>
  );
}

const FAILURE_MESSAGE: Record<string, MessageKey> = {
  cancelled: 'pass.failure.cancelled',
  insufficient_funds: 'pass.failure.insufficient',
  wrong_pin: 'pass.failure.wrongPin',
  timeout: 'pass.failure.timeout',
};

export function PassFailure({ failureCode, onRetry }: { failureCode: string | null; onRetry: () => void }) {
  const { t } = useLanguage();
  return (
    <Frame
      icon={<AlertIcon className="size-6" />}
      title={t('pass.failure.title')}
      actions={
        <Button variant="solid" className="px-5 py-3" onClick={onRetry}>
          {t('pass.failure.retry')}
        </Button>
      }
    >
      <p className="text-base leading-6">{t((failureCode && FAILURE_MESSAGE[failureCode]) || 'pass.failure.other')}</p>
    </Frame>
  );
}

/** No answer from M-Pesa in time. Money may still be on its way, so this never offers a second payment first. */
export function PassTimeout() {
  const { t } = useLanguage();
  return (
    <Frame
      icon={<ClockIcon className="size-6" />}
      title={t('pass.timeout.title')}
      actions={
        <Button asChild variant="solid" className="px-5 py-3">
          <Link to="/account">{t('pass.timeout.cta')}</Link>
        </Button>
      }
    >
      <p className="text-base leading-6">{t('pass.timeout.body')}</p>
    </Frame>
  );
}

/** A pass that is running and cannot be extended yet: says why, so nobody hunts for a pay button. */
export function PassActive({ expiresAt, durationDays, returnTo }: { expiresAt: string; durationDays: number; returnTo: string }) {
  const { t, language } = useLanguage();
  return (
    <Frame
      icon={<CheckIcon className="size-6" />}
      title={t('pass.active.title')}
      actions={
        <Button asChild variant="solid" className="px-5 py-3">
          <Link to={returnTo}>{t('pass.active.cta')}</Link>
        </Button>
      }
    >
      <p className="text-base leading-6">{t('pass.active.until', { date: formatDate(expiresAt, language) })}</p>
      <p className="text-sm leading-5 text-muted-foreground">{t('pass.active.rule', { days: durationDays })}</p>
    </Frame>
  );
}
