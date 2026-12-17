import { useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { INPUT } from '@/components/assisted-search/fields';
import { Field } from '@/components/lister/editor/fields';
import { Button } from '@/components/ui/button';
import { useUploadPermissionFile } from '@/hooks/queries/use-assisted-search';
import { useRecordConsent } from '@/hooks/queries/use-visits';
import { useLanguage } from '@/hooks/use-language';
import { todayNairobi } from '@/lib/kes';
import { agreedAtIso, createConsentSchema, type ConsentValues } from '@/schemas/visits';

/** The landlord's agreement that caretakers of this building may be rewarded for vacancy reports. The proof is optional. */
export function ConsentForm({ buildingId, onRecorded }: { buildingId: string; onRecorded: () => void }) {
  const { t } = useLanguage();
  const record = useRecordConsent();
  const upload = useUploadPermissionFile();
  const [file, setFile] = useState<File | null>(null);
  const resolver = useMemo(() => zodResolver(createConsentSchema(t)), [t]);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ConsentValues>({ resolver, defaultValues: { agreedOn: todayNairobi() } });

  const save = (agreedOn: string, evidenceFileId?: string) =>
    record.mutate({ buildingId, agreedAt: agreedAtIso(agreedOn), ...(evidenceFileId && { evidenceFileId }) }, { onSuccess: onRecorded });
  const submit = (v: ConsentValues) => {
    if (!file) return save(v.agreedOn);
    upload.mutate(file, { onSuccess: (saved) => save(v.agreedOn, saved.id) });
  };

  return (
    <form onSubmit={handleSubmit(submit)} noValidate className="flex flex-col gap-5">
      <p className="max-w-prose text-[15px] leading-6 text-muted-foreground">{t('visits.consent.intro')}</p>
      <Field label={t('visits.consent.date')} error={errors.agreedOn?.message}>
        {(id) => <input id={id} type="date" max={todayNairobi()} className={`${INPUT} w-full sm:w-60`} aria-invalid={errors.agreedOn ? true : undefined} {...register('agreedOn')} />}
      </Field>
      <Field label={t('visits.consent.proof')} hint={file ? file.name : t('visits.consent.proofHint')}>
        {(id) => <input id={id} type="file" accept="image/jpeg,image/png,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-sm" />}
      </Field>
      <Button type="submit" variant="solid" className="w-fit" disabled={record.isPending || upload.isPending}>
        {t('visits.consent.submit')}
      </Button>
    </form>
  );
}
