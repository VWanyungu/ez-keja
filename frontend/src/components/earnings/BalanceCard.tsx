import { Facts } from '@/components/assisted-search/AgreementSummary';
import { useLanguage } from '@/hooks/use-language';
import { formatKes } from '@/lib/kes';
import type { Balance } from '@/types/earnings';

/** The balance as a large number, with how it adds up. Payouts happen outside the app: this is a record. */
export function BalanceCard({ balance }: { balance: Balance }) {
  const { t } = useLanguage();
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <span className="text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">{t('earnings.balance')}</span>
        <span className="text-[44px] font-semibold leading-[52px] tracking-[-0.03em]" data-testid="balance">
          {formatKes(balance.balanceKes)}
        </span>
      </div>
      <Facts
        items={[
          [t('earnings.earned'), formatKes(balance.earnedKes)],
          [t('earnings.reversed'), formatKes(balance.reversedKes)],
          [t('earnings.paid'), formatKes(balance.paidKes)],
        ]}
      />
    </div>
  );
}
