import { Link } from 'react-router-dom';
import arrowUrl from '@/assets/icons/arrow-up-right.svg';
import checkUrl from '@/assets/icons/check.svg';
import { Bezel } from '@/components/lister/Bezel';
import { Button, ButtonIcon } from '@/components/ui/button';
import { LoadingState } from '@/components/shared/LoadingState';
import { useLanguage } from '@/hooks/use-language';
import type { MessageKey } from '@/i18n/messages';
import { cn } from '@/lib/utils';
import type { BuildingDetail, PublishBlockers, VerificationStatus } from '@/types/lister';
import { buildChecklist, type ChecklistKey } from './checklist';

interface PublishPanelProps {
  building?: BuildingDetail;
  blockers?: PublishBlockers;
  blockersLoading: boolean;
  busy: boolean;
  onSave: () => void;
  onPublish: () => void;
}

const LABELS: Record<ChecklistKey, MessageKey> = {
  details: 'lister.editor.check.details',
  pin: 'lister.editor.check.pin',
  photos: 'lister.editor.check.photos',
  space: 'lister.editor.check.space',
  spacePhotos: 'lister.editor.check.spacePhotos',
};

const VERIFICATION: Record<VerificationStatus, MessageKey> = {
  unverified: 'lister.editor.verification.unverified',
  pending: 'lister.editor.verification.pending',
  verified: 'lister.editor.verification.verified',
  rejected: 'lister.editor.verification.rejected',
  revoked: 'lister.editor.verification.revoked',
};

function Mark({ done }: { done: boolean }) {
  return (
    <span aria-hidden className={cn('mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full', done ? 'bg-primary' : 'bg-warning-soft')}>
      {done ? <img src={checkUrl} alt="" className="size-3" /> : <span className="size-1.5 rounded-full bg-warning" />}
    </span>
  );
}

function Item({ done, label, messages = [] }: { done: boolean; label: string; messages?: string[] }) {
  const { t } = useLanguage();
  return (
    <li className="flex items-start gap-3">
      <Mark done={done} />
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className={cn('text-sm leading-6', done ? 'text-foreground' : 'font-medium text-warning')}>
          {label}
          <span className="sr-only"> ({done ? t('lister.editor.check.done') : t('lister.editor.check.todo')})</span>
        </span>
        {messages.map((message) => (
          <span key={message} className="text-xs leading-5 text-muted-foreground">
            {message}
          </span>
        ))}
      </div>
    </li>
  );
}

export function PublishPanel({ building, blockers, blockersLoading, busy, onSave, onPublish }: PublishPanelProps) {
  const { t } = useLanguage();
  const checklist = building && blockers ? buildChecklist({ ...building, spaceTypeCount: building.spaceTypes.length }, blockers.blockers) : null;
  const canSubmit = Boolean(blockers && (blockers.canPublish || blockers.wouldBePending));
  const draft = !building || building.status === 'draft';

  return (
    <Bezel innerClassName="flex flex-col gap-6 p-6">
      <h2 className="text-lg font-semibold tracking-tight">{t('lister.editor.check.title')}</h2>

      {!building ? (
        <p className="text-sm leading-6 text-muted-foreground">{t('lister.editor.check.saveFirst')}</p>
      ) : blockersLoading || !checklist ? (
        <LoadingState className="py-4" />
      ) : (
        <ul className="flex flex-col gap-3">
          {checklist.items.map((item) => (
            <Item
              key={item.key}
              done={item.done}
              label={item.key === 'spacePhotos' && !item.done && item.messages.length > 0 ? t('lister.editor.check.spacePhotosCount', { count: item.messages.length }) : t(LABELS[item.key])}
              messages={item.messages}
            />
          ))}
          {checklist.other.map((message) => (
            <Item key={message} done={false} label={message} />
          ))}
        </ul>
      )}

      <div className="flex flex-col gap-3">
        {draft && building && (
          <Button type="button" variant="solid" size="lg" disabled={!canSubmit || busy} onClick={onPublish} className="justify-between">
            {blockers?.canPublish === false && blockers.wouldBePending ? t('lister.editor.submitForVerification') : t('lister.editor.publish')}
            <ButtonIcon>
              <img src={arrowUrl} alt="" className="size-4" />
            </ButtonIcon>
          </Button>
        )}
        <Button type="button" variant="soft" disabled={busy} onClick={onSave} className="justify-center py-3">
          {building && !draft ? t('lister.editor.saveChanges') : t('lister.editor.saveDraft')}
        </Button>
        {draft && building && blockers?.wouldBePending && <p className="text-xs leading-5 text-muted-foreground">{t('lister.editor.check.pendingNote')}</p>}
      </div>

      {building && (
        <div className="flex flex-col gap-3 rounded-2xl bg-muted p-4">
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="font-medium">{t('lister.editor.verification.title')}</span>
            <span className={cn('font-medium', building.verificationStatus === 'verified' ? 'text-accent-foreground' : 'text-muted-foreground')}>{t(VERIFICATION[building.verificationStatus])}</span>
          </div>
          <Link to="/lister/verification" className="w-fit text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-primary-bright">
            {t('lister.editor.verification.manage')}
          </Link>
        </div>
      )}
    </Bezel>
  );
}
