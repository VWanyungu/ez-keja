import { Pill } from '@/components/lister/Pill';
import { EmptyState } from '@/components/shared/EmptyState';
import { Button } from '@/components/ui/button';
import { useFormat } from '@/hooks/use-format';
import { useLanguage } from '@/hooks/use-language';
import type { MessageKey } from '@/i18n/messages';
import { formatKes } from '@/lib/kes';
import { cn } from '@/lib/utils';
import type { EarningEntry, EarningPayout } from '@/types/earnings';

interface LedgerProps {
  entries: EarningEntry[];
  hasMore: boolean;
  loadingMore: boolean;
  onMore: () => void;
  /** Admin: an extra control on each entry (reverse). */
  entryAction?: (entry: EarningEntry) => React.ReactNode;
}

/** What was earned and reversed, newest first. A reversal is a negative row. */
export function Ledger({ entries, hasMore, loadingMore, onMore, entryAction }: LedgerProps) {
  const { t } = useLanguage();
  const format = useFormat();
  if (entries.length === 0) return <EmptyState className="py-8" title={t('earnings.empty')} description={t('earnings.emptyBody')} />;
  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col gap-3">
        {entries.map((e) => (
          <li key={e.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-2xl bg-muted px-5 py-4">
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="font-medium">{e.reversalOf ? t('earnings.reversal') : t(`earnings.kind.${e.kind}` as MessageKey)}</span>
              <span className="text-sm text-muted-foreground">{[format.date(e.createdAt), e.buildingName, e.note].filter(Boolean).join(' · ')}</span>
            </div>
            <div className="flex items-center gap-4">
              <span className={cn('text-lg font-semibold tabular-nums', e.amountKes < 0 && 'text-destructive')}>
                {e.amountKes > 0 ? '+' : '−'}
                {formatKes(Math.abs(e.amountKes))}
              </span>
              {entryAction?.(e)}
            </div>
          </li>
        ))}
      </ul>
      {hasMore && (
        <Button type="button" variant="soft" className="w-fit" disabled={loadingMore} onClick={onMore}>
          {t('earnings.more')}
        </Button>
      )}
    </div>
  );
}

/** Payouts recorded by Admin (M-Pesa receipt and date). A voided payout counts towards the balance again. */
export function Payouts({ payouts, payoutAction }: { payouts: EarningPayout[]; payoutAction?: (payout: EarningPayout) => React.ReactNode }) {
  const { t } = useLanguage();
  const format = useFormat();
  if (payouts.length === 0) return <p className="text-sm text-muted-foreground">{t('earnings.noPayouts')}</p>;
  return (
    <ul className="flex flex-col gap-3">
      {payouts.map((p) => (
        <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-2xl bg-muted px-5 py-4">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className={cn('font-medium', p.voidedAt && 'line-through')}>{formatKes(p.amountKes)}</span>
            <span className="text-sm text-muted-foreground">
              {t('earnings.receipt', { receipt: p.mpesaReceipt })} · {format.date(p.paidAt)}
              {p.note ? ` · ${p.note}` : ''}
            </span>
            {p.voidedAt && <span className="text-sm text-destructive">{t('earnings.voided', { reason: p.voidReason ?? '' })}</span>}
          </div>
          <div className="flex items-center gap-3">
            {!p.voidedAt && <Pill tone="teal">{t('earnings.recorded')}</Pill>}
            {!p.voidedAt && payoutAction?.(p)}
          </div>
        </li>
      ))}
    </ul>
  );
}
