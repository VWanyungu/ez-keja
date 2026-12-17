import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Field } from '@/components/lister/editor/fields';
import { ErrorState } from '@/components/shared/ErrorState';
import { LoadingState } from '@/components/shared/LoadingState';
import { Button } from '@/components/ui/button';
import { FieldInput, NativeSelect } from '@/components/viewing/NativeSelect';
import { useQueueActions, useSessionQueue } from '@/hooks/queries/use-viewing-queue';
import { useLanguage } from '@/hooks/use-language';
import { formatTime } from '@/lib/datetime';
import { walkInSchema } from '@/schemas/viewing-queue';
import type { QueueEntry } from '@/types/viewing-queue';
import type { QueueEntryAction } from '@/api/viewing-queue';

interface QueueBoardProps {
  sessionId: string;
  /** For the walk-in's optional space type. */
  spaceTypes: Array<{ id: string; name: string }>;
}

type Group = 'called' | 'waiting' | 'expected' | 'done';

const groupOf = (e: QueueEntry): Group => {
  if (e.status === 'called') return 'called';
  if (e.status === 'waiting') return e.arrivedAt ? 'waiting' : 'expected';
  return 'done';
};

const GROUPS: Group[] = ['called', 'waiting', 'expected', 'done'];

/** Which buttons a row offers: the next legal steps for its state (the API still checks every one). */
const actionsFor = (group: Group): QueueEntryAction[] =>
  group === 'called' ? ['complete', 'no-show'] : group === 'waiting' ? ['call', 'cancel'] : group === 'expected' ? ['arrive', 'no-show'] : [];

function WalkInForm({ sessionId, spaceTypes }: QueueBoardProps) {
  const { t } = useLanguage();
  const { walkIn } = useQueueActions(sessionId);
  const [spaceTypeId, setSpaceTypeId] = useState('');
  const form = useForm<{ label: string }>({ resolver: zodResolver(walkInSchema(t)), defaultValues: { label: '' } });
  return (
    <form
      noValidate
      className="flex flex-col gap-3 sm:flex-row sm:items-end"
      onSubmit={form.handleSubmit(({ label }) =>
        walkIn.mutate({ label, ...(spaceTypeId ? { spaceTypeId } : {}) }, { onSuccess: () => form.reset() }),
      )}
    >
      <Field label={t('viewingQueue.walkIn.label')} hint={t('viewingQueue.walkIn.hint')} error={form.formState.errors.label?.message} className="flex-1">
        {(id) => <FieldInput id={id} maxLength={40} placeholder={t('viewingQueue.walkIn.placeholder')} aria-invalid={form.formState.errors.label ? true : undefined} {...form.register('label')} />}
      </Field>
      {spaceTypes.length > 1 && (
        <Field label={t('viewingQueue.book.spaceType')} className="sm:w-48">
          {(id) => (
            <NativeSelect id={id} value={spaceTypeId} onChange={(e) => setSpaceTypeId(e.target.value)}>
              <option value="">{t('viewingQueue.walkIn.anyType')}</option>
              {spaceTypes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
      )}
      <Button type="submit" variant="solid" className="px-5 py-2.5" disabled={walkIn.isPending}>
        {t('viewingQueue.walkIn.add')}
      </Button>
    </form>
  );
}

/** The live queue of one session (refreshes by itself): add a walk-in, mark arrival, call the next, complete or mark a no-show. */
export function QueueBoard({ sessionId, spaceTypes }: QueueBoardProps) {
  const { t, language } = useLanguage();
  const queue = useSessionQueue(sessionId);
  const { callNext, entry } = useQueueActions(sessionId);

  if (queue.isPending) return <LoadingState />;
  if (queue.isError) return <ErrorState onRetry={() => void queue.refetch()} />;
  const entries = queue.data.entries;
  const busy = callNext.isPending || entry.isPending;
  const canCall = entries.some((e) => groupOf(e) === 'waiting');

  return (
    <div className="flex flex-col gap-6">
      <WalkInForm sessionId={sessionId} spaceTypes={spaceTypes} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-semibold">{t('viewingQueue.queue.board')}</h3>
        <Button variant="solid" className="px-5 py-2" disabled={!canCall || busy} onClick={() => callNext.mutate()}>
          {t('viewingQueue.queue.callNext')}
        </Button>
      </div>
      {entries.length === 0 && <p className="text-[15px] leading-6 text-muted-foreground">{t('viewingQueue.queue.empty')}</p>}
      {GROUPS.map((group) => {
        const rows = entries.filter((e) => groupOf(e) === group);
        if (rows.length === 0) return null;
        return (
          <section key={group} aria-label={t(`viewingQueue.queue.group.${group}` as const)} className="flex flex-col gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{t(`viewingQueue.queue.group.${group}` as const)}</h4>
            <ul className="flex flex-col gap-2">
              {rows.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-muted px-4 py-3">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {row.position !== null && group === 'waiting' && <span className="mr-2 tabular-nums text-muted-foreground">{row.position}.</span>}
                      {row.name}
                      {row.class === 'priority' && <span className="ml-2 text-xs font-semibold text-accent-foreground">{t('viewingQueue.queue.priorityTag')}</span>}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {row.kind === 'walk_in' ? t('viewingQueue.queue.walkInKind') : t('viewingQueue.queue.bookingKind', { time: row.slotStart ? formatTime(row.slotStart, language) : '' })}
                      {row.spaceTypeName && ` · ${row.spaceTypeName}`}
                      {group === 'done' && ` · ${t(`viewingQueue.queue.status.${row.status}` as const)}`}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {actionsFor(group).map((action) => (
                      <Button key={action} variant="soft" className="bg-background px-3 py-1 text-xs hover:bg-tint" disabled={busy} onClick={() => entry.mutate({ entryId: row.id, action })}>
                        {t(`viewingQueue.queue.action.${action}` as const)}
                      </Button>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
