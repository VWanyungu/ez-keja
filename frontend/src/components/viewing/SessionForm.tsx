import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Field } from '@/components/lister/editor/fields';
import { Button } from '@/components/ui/button';
import { FieldInput } from '@/components/viewing/NativeSelect';
import { useCreateSession } from '@/hooks/queries/use-viewing-queue';
import { useLanguage } from '@/hooks/use-language';
import { fromLocalInput } from '@/lib/datetime';
import { createSessionSchema, type CreateSessionValues } from '@/schemas/viewing-queue';

interface SessionFormProps {
  buildingId: string;
  /** Called with the new session's id once it is created. */
  onCreated?: () => void;
}

/** Publish a viewing window: when it starts and ends, how long a slot is and how many hunters fit in one. */
export function SessionForm({ buildingId, onCreated }: SessionFormProps) {
  const { t } = useLanguage();
  const create = useCreateSession(buildingId);
  const form = useForm<CreateSessionValues>({
    resolver: zodResolver(createSessionSchema(t)),
    defaultValues: { startsAt: '', endsAt: '', slotMinutes: 15, capacityPerSlot: 2 },
  });
  const { errors } = form.formState;

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={form.handleSubmit((values) =>
        create.mutate(
          { startsAt: fromLocalInput(values.startsAt), endsAt: fromLocalInput(values.endsAt), slotMinutes: values.slotMinutes, capacityPerSlot: values.capacityPerSlot },
          {
            onSuccess: () => {
              form.reset();
              onCreated?.();
            },
          },
        ),
      )}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('viewingQueue.form.startsAt')} error={errors.startsAt?.message}>
          {(id) => <FieldInput id={id} type="datetime-local" aria-invalid={errors.startsAt ? true : undefined} {...form.register('startsAt')} />}
        </Field>
        <Field label={t('viewingQueue.form.endsAt')} error={errors.endsAt?.message}>
          {(id) => <FieldInput id={id} type="datetime-local" aria-invalid={errors.endsAt ? true : undefined} {...form.register('endsAt')} />}
        </Field>
        <Field label={t('viewingQueue.form.slotMinutes')} hint={t('viewingQueue.form.slotHint')} error={errors.slotMinutes?.message}>
          {(id) => <FieldInput id={id} type="number" inputMode="numeric" min={5} max={120} aria-invalid={errors.slotMinutes ? true : undefined} {...form.register('slotMinutes', { valueAsNumber: true })} />}
        </Field>
        <Field label={t('viewingQueue.form.capacity')} hint={t('viewingQueue.form.capacityHint')} error={errors.capacityPerSlot?.message}>
          {(id) => <FieldInput id={id} type="number" inputMode="numeric" min={1} max={10} aria-invalid={errors.capacityPerSlot ? true : undefined} {...form.register('capacityPerSlot', { valueAsNumber: true })} />}
        </Field>
      </div>
      <Button type="submit" variant="solid" className="w-fit px-6 py-2.5" disabled={create.isPending}>
        {create.isPending ? t('viewingQueue.form.creating') : t('viewingQueue.form.create')}
      </Button>
    </form>
  );
}
