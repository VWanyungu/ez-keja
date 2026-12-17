import { useState } from 'react';
import { INPUT, NativeSelect } from '@/components/assisted-search/fields';
import { ViewingsList } from '@/components/assisted-search/ViewingsList';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/lister/editor/fields';
import { useScheduleViewing, useUpdateViewing } from '@/hooks/queries/use-assisted-search';
import { useFormat } from '@/hooks/use-format';
import { useLanguage } from '@/hooks/use-language';
import type { AgentSearchDetail } from '@/types/assisted-search';

/** `datetime-local` has no zone; viewings happen in Ngong, so it is read as Nairobi time (+03:00). */
const toNairobiIso = (local: string) => new Date(`${local}:00+03:00`).toISOString();

/** Viewings used against the cap (a viewing the agent cancelled does not count), the window end, the schedule form and the status buttons. */
export function AgentViewings({ search, editable }: { search: AgentSearchDetail; editable: boolean }) {
  const { t } = useLanguage();
  const format = useFormat();
  const schedule = useScheduleViewing(search.id);
  const update = useUpdateViewing(search.id);
  const [candidateId, setCandidateId] = useState('');
  const [when, setWhen] = useState('');

  const max = search.agreement?.maxViewings ?? 3;
  const used = search.viewings.filter((v) => v.status !== 'cancelled_by_agent').length;
  // The API refuses a viewing for a unit the agent has not seen.
  const candidates = search.candidates.filter((c) => c.agentCheckedAt);
  const full = used >= max;

  return (
    <div className="flex flex-col gap-5">
      <p className="text-[15px]">
        <span className="font-medium">{t('assistedSearch.viewing.count', { used, max })}</span>
        {search.dueAt && <span className="text-muted-foreground"> · {t('assistedSearch.viewing.windowEnds', { date: format.date(search.dueAt) })}</span>}
      </p>
      {search.viewings.length > 0 && (
        <ViewingsList
          viewings={search.viewings}
          candidates={search.candidates}
          actions={(v) =>
            editable &&
            v.status === 'scheduled' && (
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="soft" disabled={update.isPending} onClick={() => update.mutate({ viewingId: v.id, patch: { status: 'done' } })}>
                  {t('assistedSearch.viewing.markDone')}
                </Button>
                <Button type="button" variant="soft" disabled={update.isPending} onClick={() => update.mutate({ viewingId: v.id, patch: { status: 'no_show' } })}>
                  {t('assistedSearch.viewing.markNoShow')}
                </Button>
                <Button type="button" variant="soft" disabled={update.isPending} onClick={() => update.mutate({ viewingId: v.id, patch: { status: 'cancelled_by_agent' } })}>
                  {t('assistedSearch.viewing.cancel')}
                </Button>
              </div>
            )
          }
        />
      )}
      {editable && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            schedule.mutate({ candidateId, scheduledFor: toNairobiIso(when) }, { onSuccess: () => setWhen('') });
          }}
          className="flex flex-col gap-4"
        >
          {full && <p className="text-sm text-muted-foreground">{t('assistedSearch.viewing.limitReached')}</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('assistedSearch.viewing.unit')}>
              {(id) => (
                <NativeSelect id={id} value={candidateId} onChange={(e) => setCandidateId(e.target.value)} disabled={full}>
                  <option value="">{t('assistedSearch.form.choose')}</option>
                  {candidates.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </NativeSelect>
              )}
            </Field>
            <Field label={t('assistedSearch.viewing.when')}>
              {(id) => <input id={id} type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} disabled={full} className={`${INPUT} w-full`} />}
            </Field>
          </div>
          <Button type="submit" variant="solid" className="w-fit" disabled={full || !candidateId || !when || schedule.isPending}>
            {t('assistedSearch.viewing.schedule')}
          </Button>
        </form>
      )}
    </div>
  );
}
