import { BalanceCard } from '@/components/earnings/BalanceCard';
import { Ledger, Payouts } from '@/components/earnings/Ledger';
import { PeriodFilter, usePeriod } from '@/components/earnings/PeriodFilter';
import { Gate, PageFrame, Section } from '@/components/assisted-search/PageFrame';
import { Notice } from '@/components/assisted-search/fields';
import { useMyEarnings } from '@/hooks/queries/use-earnings';
import { useLanguage } from '@/hooks/use-language';

/** `/earnings`: an agent's or caretaker's balance, what it is made of, and the payouts Admin has recorded. */
export default function EarningsPage() {
  const { t } = useLanguage();
  const [period, setPeriod] = usePeriod();
  const earnings = useMyEarnings(period);
  return (
    <PageFrame title={t('earnings.title')} narrow>
      <Notice>{t('earnings.ledgerNote')}</Notice>
      <Section>
        <Gate query={earnings} data={earnings.first}>
          {(first) => <BalanceCard balance={first.balance} />}
        </Gate>
      </Section>
      <Section title={t('earnings.entries')}>
        <PeriodFilter period={period} onChange={setPeriod} />
        <Gate query={earnings} data={earnings.items}>
          {(items) => <Ledger entries={items} hasMore={Boolean(earnings.hasNextPage)} loadingMore={earnings.isFetchingNextPage} onMore={() => void earnings.fetchNextPage()} />}
        </Gate>
      </Section>
      <Section title={t('earnings.payouts')}>
        <Gate query={earnings} data={earnings.first}>
          {(first) => <Payouts payouts={first.payouts} />}
        </Gate>
      </Section>
    </PageFrame>
  );
}
