import { useCallback, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PassForm } from '@/components/pass/PassForm';
import { PassActive, PassFailure, PassSuccess, PassTimeout } from '@/components/pass/PassOutcome';
import { PassPerks } from '@/components/pass/PassPerks';
import { PassWaiting } from '@/components/pass/PassWaiting';
import { safeReturnTo } from '@/components/pass/links';
import { ErrorState } from '@/components/shared/ErrorState';
import { LoadingState } from '@/components/shared/LoadingState';
import { Reveal } from '@/components/shared/Reveal';
import { Button } from '@/components/ui/button';
import { useCharge, usePass, usePurchasePass } from '@/hooks/queries/use-pass';
import { useSession } from '@/hooks/queries/use-session';
import { useLanguage } from '@/hooks/use-language';
import type { MyPass, PassFeature } from '@/types/pass';

const FEATURES: readonly string[] = ['vacancies', 'contact', 'viewing'];

/** The right-hand panel: whichever step of the purchase the buyer is on. */
function PassStage({ pass, returnTo }: { pass: MyPass; returnTo: string }) {
  const { t } = useLanguage();
  const { user } = useSession();
  const purchase = usePurchasePass();
  // undefined: follow the server (a pending charge resumes after a reload). null: the buyer chose to try again.
  const [chargeId, setChargeId] = useState<string | null | undefined>(undefined);
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  const [mountedAt] = useState(() => Date.now());

  const activeId = chargeId === undefined ? (pass.pendingCharge?.id ?? null) : chargeId;
  const charge = useCharge(activeId);
  const onTimeout = useCallback(() => setTimedOut(true), []);

  if (!pass.required) {
    return (
      <div className="flex flex-col items-start gap-4">
        <h2 className="text-2xl font-semibold leading-8 tracking-[-0.015em]">{t('pass.free.title')}</h2>
        <p className="text-base leading-6">{t('pass.free.body')}</p>
        <Button asChild variant="solid" className="px-5 py-3">
          <Link to="/search">{t('pass.free.cta')}</Link>
        </Button>
      </div>
    );
  }

  if (activeId !== null) {
    if (charge.isPending) return <LoadingState />;
    if (!charge.data) return <ErrorState onRetry={() => void charge.refetch()} />;
    const { status, failureCode, mpesaReceipt, expiresAt } = charge.data;
    if (status === 'succeeded') return <PassSuccess expiresAt={expiresAt ?? pass.current?.expiresAt} receipt={mpesaReceipt} returnTo={returnTo} />;
    if (status === 'failed') return <PassFailure failureCode={failureCode} onRetry={() => setChargeId(null)} />;
    if (status === 'expired' || timedOut) return <PassTimeout />;
    const created = pass.pendingCharge?.createdAt ? Date.parse(pass.pendingCharge.createdAt) : Number.NaN;
    const startedAt = sentAt ?? (Number.isNaN(created) ? mountedAt : created);
    return <PassWaiting amountKes={pass.price.amountKes} startedAt={startedAt} onTimeout={onTimeout} />;
  }

  if (pass.active && !pass.canPurchase && pass.current) {
    return <PassActive expiresAt={pass.current.expiresAt} durationDays={pass.price.durationDays} returnTo={returnTo} />;
  }

  return (
    <PassForm
      pass={pass}
      defaultPhone={user?.phone ?? ''}
      isPending={purchase.isPending}
      onSubmit={(msisdn) =>
        purchase.mutate(msisdn, {
          onSuccess: ({ chargeId: id }) => {
            setSentAt(Date.now());
            setTimedOut(false);
            setChargeId(id);
          },
        })
      }
    />
  );
}

export default function PassPage() {
  const { t } = useLanguage();
  const [params] = useSearchParams();
  const pass = usePass();
  const returnTo = safeReturnTo(params.get('returnTo'));
  const feature = params.get('feature');
  const highlight = FEATURES.includes(feature ?? '') ? (feature as PassFeature) : undefined;

  return (
    <section className="px-4 pb-24 pt-[132px] md:px-10 lg:px-20">
      <div className="mx-auto grid max-w-[1280px] gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,460px)] lg:gap-20">
        <Reveal className="flex flex-col gap-10">
          <div className="flex flex-col items-start gap-5">
            <span className="rounded-full bg-accent px-3 py-1 text-[10px] font-medium uppercase tracking-[0.2em] text-accent-foreground">
              {t('pass.eyebrow')}
            </span>
            <h1 className="text-4xl font-semibold leading-[1.1] tracking-[-0.03em] md:text-5xl">{t('pass.title')}</h1>
            <p className="max-w-xl text-base leading-7 text-muted-foreground">{t('pass.lead', { days: pass.data?.price.durationDays ?? 14 })}</p>
          </div>
          <PassPerks highlight={highlight} />
        </Reveal>

        <Reveal delay={120} className="lg:pt-6">
          <div className="rounded-[2rem] bg-accent p-6 sm:p-8">
            {pass.isPending ? (
              <LoadingState />
            ) : pass.isError ? (
              <ErrorState onRetry={() => void pass.refetch()} />
            ) : (
              <PassStage pass={pass.data} returnTo={returnTo} />
            )}
          </div>
        </Reveal>
      </div>
    </section>
  );
}
