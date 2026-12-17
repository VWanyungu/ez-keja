import { useState } from 'react';
import { Field } from '@/components/lister/editor/fields';
import { Button } from '@/components/ui/button';
import { FieldInput } from '@/components/viewing/NativeSelect';
import { useChangeAdStatus } from '@/hooks/queries/use-ads';
import { useLanguage } from '@/hooks/use-language';
import { endingSoon, daysLeft, lifecycleFor, needsReason } from '@/lib/ads';
import type { AdBase, AdEntity, AdLifecycle } from '@/types/ads';

interface AdLifecycleProps {
  entity: AdEntity;
  ad: Pick<AdBase, 'id' | 'status'>;
  /** Why this ad cannot be activated yet ("add an image and a link"); disables Activate and shows the text. */
  blocker?: string | null;
}

/** Activate, pause, resume and end for one ad. Pause and end ask for a reason first; the API checks the state change. */
export function AdLifecycleButtons({ entity, ad, blocker }: AdLifecycleProps) {
  const { t } = useLanguage();
  const change = useChangeAdStatus(entity);
  const [asking, setAsking] = useState<AdLifecycle | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();
  const actions = lifecycleFor(ad.status);
  if (actions.length === 0) return null;

  const run = (action: AdLifecycle) => {
    if (needsReason(action)) {
      setAsking(action);
      return;
    }
    change.mutate({ id: ad.id, action });
  };

  if (asking) {
    return (
      <form
        noValidate
        className="flex w-full flex-col gap-3 rounded-2xl bg-muted p-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (!reason.trim()) return setError(t('ads.status.reasonRequired'));
          setError(undefined);
          change.mutate({ id: ad.id, action: asking, reason: reason.trim() }, { onSuccess: () => { setAsking(null); setReason(''); } });
        }}
      >
        <Field label={t(`ads.status.reasonFor.${asking}` as const)} error={error}>
          {(id) => <FieldInput id={id} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} className="bg-background" aria-invalid={error ? true : undefined} />}
        </Field>
        <div className="flex gap-2">
          <Button type="submit" variant="solid" className="px-5 py-2" disabled={change.isPending}>
            {t(`ads.status.action.${asking}` as const)}
          </Button>
          <Button type="button" variant="ghost" className="px-5 py-2" onClick={() => setAsking(null)}>
            {t('reviews.report.cancel')}
          </Button>
        </div>
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {actions.map((action) => (
          <Button key={action} variant="soft" className="px-4 py-1.5" disabled={change.isPending || (action === 'activate' && Boolean(blocker))} onClick={() => run(action)}>
            {t(`ads.status.action.${action}` as const)}
          </Button>
        ))}
      </div>
      {ad.status === 'draft' && blocker && <p className="text-sm text-warning">{blocker}</p>}
    </div>
  );
}

/** The status line of an ad: its state, the reason it was paused or ended, and an "ends in N days" note for an active one close to its end. */
export function AdStatusLine({ ad }: { ad: Pick<AdBase, 'status' | 'endsOn'> & { statusReason?: string | null } }) {
  const { t } = useLanguage();
  const soon = endingSoon(ad);
  const left = daysLeft(ad.endsOn);
  return (
    <p className="text-sm">
      <span className="font-medium text-accent-foreground">{t(`ads.status.${ad.status}` as const)}</span>
      {soon && left !== null && <span className="ml-2 font-medium text-warning">{left === 0 ? t('ads.status.endsToday') : t('ads.status.endsIn', { days: left })}</span>}
      {ad.statusReason && <span className="text-muted-foreground"> · {ad.statusReason}</span>}
    </p>
  );
}
