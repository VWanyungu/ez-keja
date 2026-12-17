import { useState } from 'react';
import { ApiError } from '@/api/client';
import { Notice } from '@/components/assisted-search/fields';
import { Field, TextArea } from '@/components/lister/editor/fields';
import { VacantStepper } from '@/components/lister/VacantStepper';
import { PhotoCapture } from '@/components/visits/PhotoCapture';
import { Button, ButtonIcon } from '@/components/ui/button';
import { ArrowUpRightIcon } from '@/components/lister/verification/icons';
import { useRecordVisit } from '@/hooks/queries/use-visits';
import { useLanguage } from '@/hooks/use-language';
import type { PublicSpaceType } from '@/types/building';
import type { VisitPhoto, VisitResult } from '@/types/visits';

interface VisitFormProps {
  buildingId: string;
  spaceTypes: PublicSpaceType[];
  onRecorded: (result: VisitResult) => void;
}

// Staff always see vacancy facts, so the key is present; the type allows its absence for free viewers of the public page.
const vacant = (s: PublicSpaceType) => s.vacantCount ?? 0;

/**
 * One row per space type, as the visit must confirm every one (the API refuses an incomplete visit). The photo goes
 * first; its server time is the visit's stamp. No time and no location are sent.
 */
export function VisitForm({ buildingId, spaceTypes, onRecorded }: VisitFormProps) {
  const { t } = useLanguage();
  const record = useRecordVisit();
  const [photo, setPhoto] = useState<VisitPhoto | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>(() => Object.fromEntries(spaceTypes.map((s) => [s.id, vacant(s)])));
  const [note, setNote] = useState('');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!photo) return;
    record.mutate(
      { buildingId, photoFileId: photo.fileId, counts: spaceTypes.map((s) => ({ spaceTypeId: s.id, vacantCount: counts[s.id] ?? vacant(s) })), ...(note.trim() && { note: note.trim() }) },
      {
        onSuccess: onRecorded,
        // A photo the API turned down (too old, used already) has to be taken again.
        onError: (err) => {
          if (err instanceof ApiError && err.code === 'VISIT_PHOTO_INVALID') setPhoto(null);
        },
      },
    );
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-8">
      <section className="flex flex-col gap-3" aria-labelledby="visit-photo">
        <h2 id="visit-photo" className="text-lg font-semibold tracking-tight">
          {t('visits.record.photo')}
        </h2>
        <PhotoCapture value={photo} onChange={setPhoto} />
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="visit-counts">
        <h2 id="visit-counts" className="text-lg font-semibold tracking-tight">
          {t('visits.record.counts')}
        </h2>
        <p className="text-sm text-muted-foreground">{t('visits.record.countsHint')}</p>
        <ul className="flex flex-col gap-3">
          {spaceTypes.map((s) => (
            <li key={s.id} role="group" aria-label={s.name} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-2xl bg-muted px-5 py-4">
              <span className="flex min-w-0 flex-col">
                <span className="font-medium">{s.name}</span>
                <span className="text-sm text-muted-foreground">{t('visits.record.was', { count: vacant(s) })}</span>
              </span>
              <VacantStepper value={counts[s.id] ?? vacant(s)} onChange={(value) => setCounts((c) => ({ ...c, [s.id]: value }))} className="[&_button]:bg-card" />
            </li>
          ))}
        </ul>
      </section>

      <Field label={t('visits.record.note')}>{(id) => <TextArea id={id} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} className="min-h-[72px]" />}</Field>

      {!photo && <Notice>{t('visits.record.needPhoto')}</Notice>}
      <Button type="submit" variant="solid" size="lg" className="w-full justify-between" disabled={!photo || record.isPending}>
        {record.isPending ? t('visits.record.saving') : t('visits.record.submit')}
        <ButtonIcon>
          <ArrowUpRightIcon />
        </ButtonIcon>
      </Button>
    </form>
  );
}
