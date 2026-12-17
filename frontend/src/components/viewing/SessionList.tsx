import { useState } from 'react';
import { Field } from '@/components/lister/editor/fields';
import { Button } from '@/components/ui/button';
import { FieldInput } from '@/components/viewing/NativeSelect';
import { useCancelSession, useUpdateSession } from '@/hooks/queries/use-viewing-queue';
import { useLanguage } from '@/hooks/use-language';
import { formatDay, formatTime, fromLocalInput, toLocalInput } from '@/lib/datetime';
import { cn } from '@/lib/utils';
import type { ViewingSession } from '@/types/viewing-queue';

type Phase = 'upcoming' | 'running' | 'ended';

/** Where a session is in time: not started, running, or past its end (its queue can still be finished). */
export function sessionPhase(session: ViewingSession, now: number = Date.now()): Phase {
  if (new Date(session.endsAt).getTime() <= now) return 'ended';
  return new Date(session.startsAt).getTime() > now ? 'upcoming' : 'running';
}

interface SessionRowProps {
  session: ViewingSession;
  selected: boolean;
  onSelect: () => void;
}

function SessionRow({ session, selected, onSelect }: SessionRowProps) {
  const { t, language } = useLanguage();
  const update = useUpdateSession();
  const cancel = useCancelSession();
  const [mode, setMode] = useState<'edit' | 'cancel' | null>(null);
  const [endsAt, setEndsAt] = useState(toLocalInput(session.endsAt));
  const [capacity, setCapacity] = useState(String(session.capacityPerSlot));
  const [reason, setReason] = useState('');
  const phase = sessionPhase(session);

  return (
    <li className={cn('flex flex-col gap-3 rounded-2xl p-4', selected ? 'bg-accent' : 'bg-muted')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium">
            {formatDay(session.startsAt, language)}, {formatTime(session.startsAt, language)}–{formatTime(session.endsAt, language)}
          </p>
          <p className="text-sm text-muted-foreground">
            {t('viewingQueue.sessions.meta', { minutes: session.slotMinutes, capacity: session.capacityPerSlot })}
            {' · '}
            {t(`viewingQueue.sessions.phase.${phase}` as const)}
            {session.priorityEnabled && ` · ${t('viewingQueue.sessions.priorityOn')}`}
          </p>
        </div>
        <Button variant={selected ? 'solid' : 'soft'} className="px-4 py-1.5" aria-pressed={selected} onClick={onSelect}>
          {t('viewingQueue.sessions.showQueue')}
        </Button>
      </div>
      {phase === 'upcoming' && !mode && (
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" className="px-3 py-1 text-xs" onClick={() => setMode('edit')}>
            {t('viewingQueue.sessions.edit')}
          </Button>
          <Button variant="ghost" className="px-3 py-1 text-xs" onClick={() => setMode('cancel')}>
            {t('viewingQueue.sessions.cancel')}
          </Button>
        </div>
      )}
      {phase !== 'upcoming' && !mode && phase === 'running' && (
        <Button variant="ghost" className="w-fit px-3 py-1 text-xs" onClick={() => setMode('cancel')}>
          {t('viewingQueue.sessions.cancel')}
        </Button>
      )}
      {mode === 'edit' && (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            update.mutate(
              { sessionId: session.id, endsAt: fromLocalInput(endsAt), capacityPerSlot: Number(capacity) },
              { onSuccess: () => setMode(null) },
            );
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('viewingQueue.form.endsAt')}>{(id) => <FieldInput id={id} type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} className="bg-background" />}</Field>
            <Field label={t('viewingQueue.form.capacity')}>
              {(id) => <FieldInput id={id} type="number" min={1} max={10} value={capacity} onChange={(e) => setCapacity(e.target.value)} className="bg-background" />}
            </Field>
          </div>
          <div className="flex gap-2">
            <Button type="submit" variant="solid" className="px-4 py-1.5" disabled={update.isPending}>
              {t('viewingQueue.sessions.save')}
            </Button>
            <Button type="button" variant="ghost" className="px-4 py-1.5" onClick={() => setMode(null)}>
              {t('viewingQueue.sessions.back')}
            </Button>
          </div>
        </form>
      )}
      {mode === 'cancel' && (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            cancel.mutate({ sessionId: session.id, reason: reason.trim() || undefined }, { onSuccess: () => setMode(null) });
          }}
        >
          <p className="text-sm leading-5">{t('viewingQueue.sessions.cancelWarning')}</p>
          <Field label={t('viewingQueue.sessions.reason')}>
            {(id) => <FieldInput id={id} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className="bg-background" />}
          </Field>
          <div className="flex gap-2">
            <Button type="submit" variant="solid" className="px-4 py-1.5" disabled={cancel.isPending}>
              {t('viewingQueue.sessions.confirmCancel')}
            </Button>
            <Button type="button" variant="ghost" className="px-4 py-1.5" onClick={() => setMode(null)}>
              {t('viewingQueue.sessions.back')}
            </Button>
          </div>
        </form>
      )}
    </li>
  );
}

interface SessionListProps {
  sessions: ViewingSession[];
  selectedId: string | null;
  onSelect: (sessionId: string) => void;
}

/** A building's open sessions for its maintainer: when, slot size and capacity, edit before it starts, cancel, and which queue to show. */
export function SessionList({ sessions, selectedId, onSelect }: SessionListProps) {
  return (
    <ul className="flex flex-col gap-3">
      {sessions.map((session) => (
        <SessionRow key={session.id} session={session} selected={session.id === selectedId} onSelect={() => onSelect(session.id)} />
      ))}
    </ul>
  );
}
