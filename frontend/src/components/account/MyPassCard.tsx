import { Link } from 'react-router-dom';
import { daysLeft, formatDate, formatKes } from '@/components/pass/format';
import { passPath } from '@/components/pass/links';
import { ErrorState } from '@/components/shared/ErrorState';
import { LoadingState } from '@/components/shared/LoadingState';
import { Button } from '@/components/ui/button';
import { usePass, usePassCharges } from '@/hooks/queries/use-pass';
import { useLanguage } from '@/hooks/use-language';
import type { MessageKey } from '@/i18n/messages';
import { cn } from '@/lib/utils';
import type { Charge, MyPass } from '@/types/pass';

const HISTORY_LIMIT = 5;

function statusKey(charge: Charge): MessageKey {
  return charge.refundedKes ? 'pass.status.refunded' : (`pass.status.${charge.status}` as MessageKey);
}

/** The status tile: one line that says where the pass stands, and the one button that makes sense next. */
function PassStatus({ pass }: { pass: MyPass }) {
  const { t, language } = useLanguage();
  const link = (to: string, label: MessageKey) => (
    <Button asChild variant="solid" className="px-5 py-3">
      <Link to={to}>{t(label)}</Link>
    </Button>
  );

  let tone = 'bg-muted';
  let title: string;
  let detail: string | null = null;
  let action: React.ReactNode = null;

  if (!pass.required) {
    title = t('pass.mine.free');
  } else if (pass.pendingCharge) {
    title = t('pass.mine.pending');
    action = link(passPath('/account'), 'pass.mine.pendingOpen');
  } else if (pass.active && pass.current) {
    tone = 'bg-accent';
    title = t('pass.mine.active', { date: formatDate(pass.current.expiresAt, language) });
    const days = daysLeft(pass.current.expiresAt);
    detail = days === 1 ? t('pass.mine.daysLeftOne') : t('pass.mine.daysLeft', { days });
    if (pass.current.source === 'admin_grant') detail = `${detail} · ${t('pass.mine.grant')}`;
    if (pass.canPurchase) action = link(passPath('/account'), 'pass.mine.extend');
  } else if (pass.lastExpiresAt) {
    title = t('pass.mine.expired', { date: formatDate(pass.lastExpiresAt, language) });
    action = link(passPath('/account'), 'pass.mine.buyAgain');
  } else {
    title = t('pass.mine.none');
    action = link(passPath('/account'), 'pass.mine.buy');
  }

  return (
    <div className={cn('flex flex-col gap-4 rounded-2xl p-5 sm:flex-row sm:items-center sm:justify-between', tone)}>
      <div className="min-w-0">
        <p className="text-base font-semibold leading-6">{title}</p>
        {detail && <p className="text-sm leading-5 text-muted-foreground">{detail}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

function History({ charges }: { charges: Charge[] }) {
  const { t, language } = useLanguage();
  const items = charges.filter((c) => c.purpose === 'pass').slice(0, HISTORY_LIMIT);
  return (
    <div className="mt-8 flex flex-col gap-3">
      <h3 className="text-sm font-medium uppercase tracking-[0.12em] text-muted-foreground">{t('pass.history.title')}</h3>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('pass.history.empty')}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((charge) => (
            <li key={charge.id} className="flex items-center justify-between gap-4 rounded-2xl bg-muted px-5 py-3.5">
              <div className="min-w-0">
                <p className="text-sm font-medium">
                  {t('pass.price', { amount: formatKes(charge.amountKes) })}
                  <span className="text-muted-foreground"> · {formatDate(charge.createdAt, language)}</span>
                </p>
                <p className="truncate font-mono text-xs text-muted-foreground">
                  {charge.mpesaReceipt ? t('pass.history.receipt', { receipt: charge.mpesaReceipt }) : t('pass.history.noReceipt')}
                </p>
              </div>
              <span className="shrink-0 text-xs font-medium text-muted-foreground">{t(statusKey(charge))}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** "My pass" on the account page: status, expiry and the payment list. AccountPage mounts it with no props. */
export function MyPassCard() {
  const { t } = useLanguage();
  const pass = usePass();
  const charges = usePassCharges();

  return (
    <section aria-labelledby="my-pass-title">
      <h2 id="my-pass-title" className="mb-6 text-2xl font-semibold leading-8 tracking-[-0.015em]">
        {t('pass.mine.title')}
      </h2>
      {pass.isPending ? (
        <LoadingState />
      ) : pass.isError ? (
        <ErrorState onRetry={() => void pass.refetch()} />
      ) : (
        <>
          <PassStatus pass={pass.data} />
          {pass.data.required && charges.data && <History charges={charges.data.items} />}
        </>
      )}
    </section>
  );
}
