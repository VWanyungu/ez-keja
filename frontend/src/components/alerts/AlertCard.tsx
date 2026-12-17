import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { useDeleteAlert, useSetAlertActive } from '@/hooks/queries/use-alerts';
import { useAreas, useCategories, useCurrencies } from '@/hooks/queries/use-reference';
import { useLanguage } from '@/hooks/use-language';
import { categoryName } from '@/lib/format';
import type { VacancyAlert } from '@/types/alerts';

const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

/** One saved alert as a row: its criteria in words, a pause switch and a delete with a confirm step. */
export function AlertCard({ alert }: { alert: VacancyAlert }) {
  const { t, language } = useLanguage();
  const areas = useAreas();
  const categories = useCategories();
  const currencies = useCurrencies();
  const setActive = useSetAlertActive();
  const remove = useDeleteAlert();
  const [confirming, setConfirming] = useState(false);

  // A radius alert made by this form is centred on an area, so the area's name can stand for the point.
  const centre = alert.lat !== null ? areas.data?.find((a) => a.centreLat === alert.lat && a.centreLng === alert.lng) : undefined;
  const where =
    alert.areaId !== null
      ? t('alerts.card.inArea', { area: alert.areaName ?? '' })
      : t('alerts.card.withinRadius', { km: number.format(alert.radiusKm ?? 0), place: centre?.name ?? `${alert.lat?.toFixed(3)}, ${alert.lng?.toFixed(3)}` });
  const category = categories.data?.find((c) => c.id === alert.categoryId);
  const code = currencies.data?.find((c) => c.id === alert.currencyId)?.code ?? '';
  const rent =
    alert.rentMin !== null && alert.rentMax !== null
      ? `${code} ${number.format(alert.rentMin)} – ${number.format(alert.rentMax)}`
      : alert.rentMax !== null
        ? t('alerts.card.rentUpTo', { amount: `${code} ${number.format(alert.rentMax)}` })
        : alert.rentMin !== null
          ? t('alerts.card.rentFrom', { amount: `${code} ${number.format(alert.rentMin)}` })
          : null;
  const summary = [where, category ? categoryName(category, language) : t('alerts.card.anyCategory'), rent ?? t('alerts.card.anyRent')].join(' · ');

  return (
    <li className="flex flex-col gap-3 rounded-2xl bg-muted p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="font-medium leading-6">{summary}</p>
          <p className="text-sm text-muted-foreground">{alert.isActive ? t('alerts.card.on') : t('alerts.card.paused')}</p>
        </div>
        <Switch
          aria-label={alert.isActive ? t('alerts.card.pause') : t('alerts.card.resume')}
          checked={alert.isActive}
          disabled={setActive.isPending}
          onCheckedChange={(isActive) => setActive.mutate({ id: alert.id, isActive })}
        />
      </div>
      {confirming ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm">{t('alerts.card.deleteAsk')}</p>
          <Button variant="solid" className="px-4 py-1.5" disabled={remove.isPending} onClick={() => remove.mutate(alert.id)}>
            {t('alerts.card.deleteYes')}
          </Button>
          <Button variant="ghost" className="px-4 py-1.5" onClick={() => setConfirming(false)}>
            {t('alerts.card.keep')}
          </Button>
        </div>
      ) : (
        <Button variant="ghost" className="w-fit px-3 py-1 text-xs" onClick={() => setConfirming(true)}>
          {t('alerts.card.delete')}
        </Button>
      )}
    </li>
  );
}
