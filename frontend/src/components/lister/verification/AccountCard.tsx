import phoneUrl from '@/assets/icons/phone.svg';
import { Bezel } from '@/components/lister/Bezel';
import { FileIcon } from '@/components/lister/icons';
import { Pill } from '@/components/lister/Pill';
import { stateOf, useFormatDay } from '@/components/lister/verification/cases';
import { CheckIcon } from '@/components/lister/verification/icons';
import { StatusPill } from '@/components/lister/verification/StatusPill';
import { useLanguage } from '@/hooks/use-language';
import { cn } from '@/lib/utils';
import type { VerificationCase } from '@/types/lister';

type StepState = 'done' | 'current' | 'todo';

function Step({ n, label, state }: { n: number; label: string; state: StepState }) {
  return (
    <li className="flex items-center gap-2.5 text-sm" aria-current={state === 'current' ? 'step' : undefined}>
      <span
        className={cn(
          'flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-medium',
          state === 'done' && 'bg-primary text-primary-foreground',
          state === 'current' && 'bg-warning-soft text-warning',
          state === 'todo' && 'bg-muted text-muted-foreground',
        )}
      >
        {state === 'done' ? <CheckIcon className="size-3.5" /> : n}
      </span>
      <span className={cn(state === 'todo' && 'text-muted-foreground')}>{label}</span>
    </li>
  );
}

function Connector({ filled }: { filled: boolean }) {
  return <li aria-hidden className={cn('h-px min-w-3 flex-1', filled ? 'bg-primary' : 'bg-foreground/15')} />;
}

function EvidenceRow({ icon, title, subtitle, chip }: { icon: React.ReactNode; title: string; subtitle: string; chip: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3 rounded-[1.25rem] bg-muted/60 p-3 pr-4">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-card text-primary shadow-[inset_0_1px_1px_hsl(0_0%_100%/0.8)] dark:shadow-none">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{title}</p>
        <p className="truncate text-[13px] leading-5 text-muted-foreground">{subtitle}</p>
      </div>
      {chip}
    </li>
  );
}

/** Step 1: the lister's own verification, from their account case. */
export function AccountCard({ accountCase }: { accountCase: VerificationCase | undefined }) {
  const { t } = useLanguage();
  const formatDay = useFormatDay();
  const state = stateOf(accountCase);
  const decided = state === 'approved' || state === 'rejected' || state === 'revoked';
  const phoneConfirmed = Boolean(accountCase?.evidenceTypes.includes('phone_confirmation'));
  const idSent = Boolean(accountCase?.evidenceTypes.includes('national_id'));

  return (
    <Bezel innerClassName="flex flex-col gap-6 p-6 sm:p-10">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-3">
          <h2 className="text-[28px] font-semibold leading-tight tracking-[-0.02em]">{t('lister.verification.step1Title')}</h2>
        </div>
        <StatusPill state={state} />
      </div>

      {accountCase && (
        <ol aria-label={t('lister.verification.progress')} className="flex items-center gap-3">
          <Step n={1} label={t('lister.verification.progress.submitted')} state="done" />
          <Connector filled />
          <Step n={2} label={t('lister.verification.progress.inReview')} state={decided ? 'done' : 'current'} />
          <Connector filled={decided} />
          <Step n={3} label={t('lister.verification.progress.decision')} state={decided ? 'done' : 'todo'} />
        </ol>
      )}

      {accountCase?.reason && (state === 'rejected' || state === 'revoked') && (
        <p className="rounded-2xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {t('lister.verification.accountReason', { reason: accountCase.reason })}
        </p>
      )}

      <ul className="flex flex-col gap-3">
        <EvidenceRow
          icon={<img src={phoneUrl} alt="" className="size-5" />}
          title={t('lister.verification.phone')}
          subtitle={
            phoneConfirmed && accountCase?.decidedAt
              ? t('lister.verification.phoneConfirmed', { date: formatDay(accountCase.decidedAt) })
              : phoneConfirmed
                ? t('lister.verification.confirmed')
                : t('lister.verification.phoneWaiting')
          }
          chip={
            phoneConfirmed ? (
              <Pill tone="teal">
                <CheckIcon />
                {t('lister.verification.confirmed')}
              </Pill>
            ) : (
              <Pill>{t('lister.verification.waiting')}</Pill>
            )
          }
        />
        <EvidenceRow
          icon={<FileIcon />}
          title={t('lister.verification.nationalId')}
          subtitle={
            idSent && accountCase
              ? t('lister.verification.nationalIdSubmitted', { date: formatDay(accountCase.submittedAt) })
              : t('lister.verification.nationalIdMissing')
          }
          chip={
            idSent ? (
              <Pill tone="teal">
                <CheckIcon />
                {t('lister.verification.received')}
              </Pill>
            ) : (
              <Pill>{t('lister.verification.missing')}</Pill>
            )
          }
        />
      </ul>
    </Bezel>
  );
}
