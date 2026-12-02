import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { DataRequestType } from '@/api/account';
import { Button } from '@/components/ui/button';
import { useCreateDataRequest, useDataRequests } from '@/hooks/queries/use-account';
import { useLanguage } from '@/hooks/use-language';
import type { MessageKey } from '@/i18n/messages';
import { cn } from '@/lib/utils';

const REQUESTS: { type: DataRequestType; title: MessageKey; action: MessageKey }[] = [
  { type: 'export', title: 'account.privacy.export', action: 'account.privacy.exportAction' },
  { type: 'correction', title: 'account.privacy.correction', action: 'account.privacy.correctionAction' },
  { type: 'deletion', title: 'account.privacy.deletion', action: 'account.privacy.deletionAction' },
];

// Rows are soft tinted tiles, not ruled lines; their buttons sit on the page colour so they read against the tile.
const ACTION = 'bg-background px-5 py-3 ring-0 hover:bg-background/70';

function Row({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <li className="flex items-center justify-between gap-6 rounded-2xl bg-muted p-5">
      <h3 className="min-w-0 text-sm font-medium leading-5">{title}</h3>
      <div className="flex shrink-0 gap-2">{children}</div>
    </li>
  );
}

function RequestRow({ request, isOpen }: { request: (typeof REQUESTS)[number]; isOpen: boolean }) {
  const { t } = useLanguage();
  const { mutate, isPending } = useCreateDataRequest();
  // Deleting an account cannot be undone, so it takes a second, explicit click.
  const [confirming, setConfirming] = useState(false);
  const isDeletion = request.type === 'deletion';

  return (
    <Row title={t(request.title)}>
      {confirming ? (
        <>
          <Button variant="outline" className={ACTION} onClick={() => setConfirming(false)}>
            {t('account.privacy.cancel')}
          </Button>
          <Button
            disabled={isPending}
            className="bg-destructive px-5 py-3 hover:bg-destructive/90"
            onClick={() => mutate(request.type, { onSettled: () => setConfirming(false) })}
          >
            {t('account.privacy.confirmDeletion')}
          </Button>
        </>
      ) : (
        <Button
          variant="outline"
          disabled={isOpen || isPending}
          className={cn(ACTION, isDeletion && 'text-destructive')}
          onClick={() => (isDeletion ? setConfirming(true) : mutate(request.type))}
        >
          {isOpen ? t('account.privacy.pending') : t(request.action)}
        </Button>
      )}
    </Row>
  );
}

export function PrivacyCard() {
  const { t } = useLanguage();
  const { data } = useDataRequests();
  const openTypes = new Set(data?.items.filter((r) => r.status === 'open' || r.status === 'in_progress').map((r) => r.type));

  return (
    <section aria-labelledby="privacy-title">
      <h2 id="privacy-title" className="text-2xl font-semibold leading-8 tracking-[-0.015em]">
        {t('account.privacy.title')}
      </h2>

      <ul className="mt-6 flex flex-col gap-3">
        <Row title={t('account.privacy.notice')}>
          {/* shortcut: there is no privacy page yet, so this lands on the 404 page until one is built (same as Register). */}
          <Button asChild variant="outline" className={ACTION}>
            <Link to="/privacy">{t('account.privacy.read')}</Link>
          </Button>
        </Row>
        {REQUESTS.map((request) => (
          <RequestRow key={request.type} request={request} isOpen={openTypes.has(request.type)} />
        ))}
      </ul>
    </section>
  );
}
