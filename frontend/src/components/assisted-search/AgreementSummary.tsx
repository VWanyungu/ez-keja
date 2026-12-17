import { useFormat } from '@/hooks/use-format';
import { useLanguage } from '@/hooks/use-language';
import { formatKes } from '@/lib/kes';
import type { Agreement, RequirementsView } from '@/types/assisted-search';

/** A label and value list: what was agreed and asked for. */
export function Facts({ items }: { items: Array<[string, React.ReactNode]> }) {
  return (
    <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
      {items.map(([label, value]) => (
        <div key={label} className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">{label}</dt>
          <dd className="break-words text-[15px] leading-6">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The requirements, and (once accepted) the agreed price and refund terms. */
export function RequirementsFacts({ requirements, agreement }: { requirements: RequirementsView; agreement?: Agreement | null }) {
  const { t } = useLanguage();
  const format = useFormat();
  const items: Array<[string, React.ReactNode]> = [
    [t('assistedSearch.form.area'), requirements.areaName],
    [t('assistedSearch.form.unitType'), requirements.spaceCategoryName],
    [t('assistedSearch.form.budget'), formatKes(requirements.budgetKes)],
    [t('assistedSearch.form.moveIn'), format.date(requirements.moveInDate)],
  ];
  if (requirements.notes) items.push([t('assistedSearch.form.notes'), requirements.notes]);
  if (agreement) {
    items.push(
      [t('assistedSearch.agreement.accepted'), format.dateTime(agreement.acceptedAt)],
      [t('assistedSearch.agreement.price'), formatKes(agreement.priceKes)],
      [t('assistedSearch.agreement.refund'), t('assistedSearch.agreement.refundValue', { refund: formatKes(agreement.refundKes), kept: formatKes(agreement.retainedKes) })],
      [t('assistedSearch.agreement.included'), t('assistedSearch.agreement.includedValue', { viewings: agreement.maxViewings, days: agreement.windowDays })],
    );
  }
  return <Facts items={items} />;
}
