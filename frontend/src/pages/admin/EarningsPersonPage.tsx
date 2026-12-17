import { Link, useParams } from 'react-router-dom';
import { Gate, PageFrame, Section } from '@/components/assisted-search/PageFrame';
import { BalanceCard } from '@/components/earnings/BalanceCard';
import { Ledger, Payouts } from '@/components/earnings/Ledger';
import { PeriodFilter, usePeriod } from '@/components/earnings/PeriodFilter';
import { AdjustmentForm, PayoutForm } from '@/components/earnings/PersonForms';
import { ReasonAction } from '@/components/earnings/ReasonAction';
import { Button } from '@/components/ui/button';
import { usePersonLedger, useReverseEntry, useVoidPayout } from '@/hooks/queries/use-earnings';
import { useLanguage } from '@/hooks/use-language';

/** `/admin/earnings/:userId`: one person's ledger, with record payout, void, reverse and adjust. */
export default function EarningsPersonPage() {
  const { t } = useLanguage();
  const { userId = '' } = useParams();
  const [period, setPeriod] = usePeriod();
  const ledger = usePersonLedger(userId, period);
  const reverse = useReverseEntry();
  const voidPayout = useVoidPayout();
  const name = ledger.first?.displayName;

  return (
    <PageFrame
      title={name ?? t('earnings.admin.person')}
      narrow
      actions={
        <Button asChild variant="soft">
          <Link to="/admin/earnings">{t('earnings.admin.back')}</Link>
        </Button>
      }
    >
      <Section>
        <Gate query={ledger} data={ledger.first}>
          {(first) => <BalanceCard balance={first.balance} />}
        </Gate>
      </Section>
      <Gate query={ledger} data={ledger.first}>
        {(first) => (
          <>
            <Section title={t('earnings.form.recordPayoutTitle')}>
              <PayoutForm userId={userId} balanceKes={first.balance.balanceKes} />
            </Section>
            <Section title={t('earnings.form.adjustTitle')}>
              <AdjustmentForm userId={userId} />
            </Section>
          </>
        )}
      </Gate>
      <Section title={t('earnings.entries')}>
        <PeriodFilter period={period} onChange={setPeriod} />
        <Gate query={ledger} data={ledger.items}>
          {(items) => (
            <Ledger
              entries={items}
              hasMore={Boolean(ledger.hasNextPage)}
              loadingMore={ledger.isFetchingNextPage}
              onMore={() => void ledger.fetchNextPage()}
              entryAction={(e) =>
                e.amountKes > 0 &&
                e.kind !== 'adjustment' && (
                  <ReasonAction label="earnings.reverse" reasonLabel="earnings.form.reason" pending={reverse.isPending} onSubmit={(reason, done) => reverse.mutate({ id: e.id, reason }, { onSuccess: done })} />
                )
              }
            />
          )}
        </Gate>
      </Section>
      <Section title={t('earnings.payouts')}>
        <Gate query={ledger} data={ledger.first}>
          {(first) => (
            <Payouts
              payouts={first.payouts}
              payoutAction={(p) => <ReasonAction label="earnings.void" reasonLabel="earnings.form.reason" pending={voidPayout.isPending} onSubmit={(reason, done) => voidPayout.mutate({ id: p.id, reason }, { onSuccess: done })} />}
            />
          )}
        </Gate>
      </Section>
    </PageFrame>
  );
}
