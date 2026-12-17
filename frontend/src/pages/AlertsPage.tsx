import { AlertCard } from '@/components/alerts/AlertCard';
import { AlertForm } from '@/components/alerts/AlertForm';
import { ListerHero } from '@/components/lister/ListerHero';
import { Bezel } from '@/components/lister/Bezel';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorState } from '@/components/shared/ErrorState';
import { LoadingState } from '@/components/shared/LoadingState';
import { Reveal } from '@/components/shared/Reveal';
import { useAlerts } from '@/hooks/queries/use-alerts';
import { useLanguage } from '@/hooks/use-language';
import { MAX_ALERTS } from '@/types/alerts';

/** Vacancy alerts: saved criteria (up to 5), the e-mail limits, and a form for a new one. Editing means delete and create again. */
export default function AlertsPage() {
  const { t } = useLanguage();
  const alerts = useAlerts();
  const list = alerts.data ?? [];
  const full = list.length >= MAX_ALERTS;

  return (
    <>
      <ListerHero title={t('alerts.title')} />
      <div className="px-4 pb-24 md:px-10 lg:px-20">
        <div className="mx-auto grid max-w-[1280px] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]">
          <Reveal>
            <Bezel innerClassName="flex flex-col gap-5 p-6 md:p-8">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <h2 className="text-xl font-semibold tracking-[-0.01em]">{t('alerts.saved')}</h2>
                <p className="text-sm text-muted-foreground">{t('alerts.count', { count: list.length, max: MAX_ALERTS })}</p>
              </div>
              {alerts.isPending ? (
                <LoadingState />
              ) : alerts.isError ? (
                <ErrorState onRetry={() => void alerts.refetch()} />
              ) : list.length === 0 ? (
                <EmptyState className="py-8" title={t('alerts.emptyTitle')} description={t('alerts.emptyBody')} />
              ) : (
                <ul className="flex flex-col gap-3">{list.map((alert) => <AlertCard key={alert.id} alert={alert} />)}</ul>
              )}
              <p className="text-sm leading-5 text-muted-foreground">{t('alerts.limits')}</p>
            </Bezel>
          </Reveal>
          <Reveal delay={100}>
            <Bezel innerClassName="flex flex-col gap-5 p-6 md:p-8">
              <h2 className="text-xl font-semibold tracking-[-0.01em]">{t('alerts.new')}</h2>
              {full ? <p role="status" className="text-[15px] leading-6 text-muted-foreground">{t('alerts.limitReached', { max: MAX_ALERTS })}</p> : <AlertForm />}
            </Bezel>
          </Reveal>
        </div>
      </div>
    </>
  );
}
