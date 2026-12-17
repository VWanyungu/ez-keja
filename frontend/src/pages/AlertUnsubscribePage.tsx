import { Link, useSearchParams } from 'react-router-dom';
import { Bezel } from '@/components/lister/Bezel';
import { Reveal } from '@/components/shared/Reveal';
import { Button } from '@/components/ui/button';
import { useUnsubscribe } from '@/hooks/queries/use-alerts';
import { useLanguage } from '@/hooks/use-language';
import { ApiError } from '@/api/client';

/**
 * The link in a vacancy-alert e-mail (public, no login). Opening it only shows a button: a mail scanner that prefetches the link must not
 * switch the alert off, so the POST waits for the click.
 */
export default function AlertUnsubscribePage() {
  const { t } = useLanguage();
  const [params] = useSearchParams();
  const alertId = params.get('alert');
  const token = params.get('token');
  const unsubscribe = useUnsubscribe();

  const invalid = !alertId || !token || (unsubscribe.error instanceof ApiError && unsubscribe.error.code === 'UNSUBSCRIBE_TOKEN_INVALID');
  let title = t('alerts.unsub.title');
  let body = t('alerts.unsub.body');
  if (unsubscribe.isSuccess) {
    title = t('alerts.unsub.doneTitle');
    body = t('alerts.unsub.doneBody');
  } else if (invalid) {
    title = t('alerts.unsub.invalidTitle');
    body = t('alerts.unsub.invalidBody');
  }

  return (
    <div className="px-4 pb-24 pt-[164px] md:px-10">
      <Reveal className="mx-auto max-w-[560px]">
        <Bezel innerClassName="flex flex-col items-start gap-5 p-8">
          <h1 className="text-3xl font-semibold leading-9 tracking-[-0.02em]">{title}</h1>
          <p role="status" className="text-[15px] leading-6 text-muted-foreground">{body}</p>
          {unsubscribe.isError && !invalid && <p role="alert" className="text-sm text-destructive">{t('alerts.unsub.error')}</p>}
          {!unsubscribe.isSuccess && !invalid && (
            <Button variant="solid" className="px-6 py-2.5" disabled={unsubscribe.isPending} onClick={() => unsubscribe.mutate({ alertId: alertId!, token: token! })}>
              {unsubscribe.isPending ? t('alerts.unsub.working') : t('alerts.unsub.confirm')}
            </Button>
          )}
          {(unsubscribe.isSuccess || invalid) && (
            <Button asChild variant="soft" className="px-6 py-2.5">
              <Link to="/search">{t('alerts.unsub.browse')}</Link>
            </Button>
          )}
        </Bezel>
      </Reveal>
    </div>
  );
}
