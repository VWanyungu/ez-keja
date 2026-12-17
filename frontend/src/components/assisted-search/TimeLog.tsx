import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { INPUT } from '@/components/assisted-search/fields';
import { Field } from '@/components/lister/editor/fields';
import { Button } from '@/components/ui/button';
import { useLogTime } from '@/hooks/queries/use-assisted-search';
import { useFormat } from '@/hooks/use-format';
import { useLanguage } from '@/hooks/use-language';
import { formatMinutes, todayNairobi } from '@/lib/kes';
import { createTimeSchema, type TimeInputValues, type TimeValues } from '@/schemas/assisted-search';
import type { TimeEntry } from '@/types/assisted-search';

/** Minutes worked on this search, by day. The weekly total counts against the agent's cap. */
export function TimeLog({ searchId, entries, editable }: { searchId: string; entries: TimeEntry[]; editable: boolean }) {
  const { t } = useLanguage();
  const format = useFormat();
  const log = useLogTime(searchId);
  const resolver = useMemo(() => zodResolver(createTimeSchema(t)), [t]);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<TimeInputValues, unknown, TimeValues>({ resolver, defaultValues: { minutes: '', workedOn: todayNairobi(), note: '' } });

  const total = entries.reduce((sum, e) => sum + e.minutes, 0);
  const submit = (v: TimeValues) => log.mutate({ minutes: v.minutes, workedOn: v.workedOn, ...(v.note && { note: v.note }) }, { onSuccess: () => reset({ minutes: '', workedOn: v.workedOn, note: '' }) });

  return (
    <div className="flex flex-col gap-5">
      <p className="text-[15px] font-medium">{t('assistedSearch.time.total', { time: formatMinutes(total) })}</p>
      {entries.length > 0 && (
        <ul className="flex flex-col gap-2 text-sm">
          {entries.map((e) => (
            <li key={e.id} className="flex flex-wrap justify-between gap-x-4 rounded-xl bg-muted px-4 py-2.5">
              <span>
                {format.date(e.workedOn)} · {formatMinutes(e.minutes)}
              </span>
              {e.note && <span className="text-muted-foreground">{e.note}</span>}
            </li>
          ))}
        </ul>
      )}
      {editable && (
        <form onSubmit={handleSubmit(submit)} noValidate className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={t('assistedSearch.time.minutes')} error={errors.minutes?.message}>
              {(id) => <input id={id} type="number" inputMode="numeric" className={`${INPUT} w-full`} aria-invalid={errors.minutes ? true : undefined} {...register('minutes')} />}
            </Field>
            <Field label={t('assistedSearch.time.day')} error={errors.workedOn?.message}>
              {(id) => <input id={id} type="date" max={todayNairobi()} className={`${INPUT} w-full`} aria-invalid={errors.workedOn ? true : undefined} {...register('workedOn')} />}
            </Field>
            <Field label={t('assistedSearch.time.note')} error={errors.note?.message}>
              {(id) => <input id={id} className={`${INPUT} w-full`} {...register('note')} />}
            </Field>
          </div>
          <Button type="submit" variant="solid" className="w-fit" disabled={log.isPending}>
            {t('assistedSearch.time.add')}
          </Button>
        </form>
      )}
    </div>
  );
}
