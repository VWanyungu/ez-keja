import { useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { INPUT } from '@/components/assisted-search/fields';
import { Chip, Field, TextArea } from '@/components/lister/editor/fields';
import { Button } from '@/components/ui/button';
import { useAddCandidate } from '@/hooks/queries/use-assisted-search';
import { useLanguage } from '@/hooks/use-language';
import { createCandidateSchema, type CandidateInputValues, type CandidateValues } from '@/schemas/assisted-search';

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/** A listed unit is named by its page: paste the link (or the id) and the unit id is read out of it. */
function ListedForm({ searchId }: { searchId: string }) {
  const { t } = useLanguage();
  const add = useAddCandidate(searchId);
  const [value, setValue] = useState('');
  const spaceTypeId = UUID.exec(value)?.[0];
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (spaceTypeId) add.mutate({ kind: 'listed', spaceTypeId }, { onSuccess: () => setValue('') });
      }}
      className="flex flex-col gap-4"
    >
      <Field label={t('assistedSearch.candidate.listedLabel')} hint={t('assistedSearch.candidate.listedHint')}>
        {(id) => <input id={id} value={value} onChange={(e) => setValue(e.target.value)} className={`${INPUT} w-full`} placeholder="https://…/space-types/…" />}
      </Field>
      <Button type="submit" variant="solid" className="w-fit" disabled={!spaceTypeId || add.isPending}>
        {t('assistedSearch.candidate.add')}
      </Button>
    </form>
  );
}

function UnlistedForm({ searchId }: { searchId: string }) {
  const { t } = useLanguage();
  const add = useAddCandidate(searchId);
  const resolver = useMemo(() => zodResolver(createCandidateSchema(t)), [t]);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CandidateInputValues, unknown, CandidateValues>({ resolver, defaultValues: { title: '', addressText: '', rentKes: '', description: '', landlordName: '', landlordPhone: '' } });

  const submit = (v: CandidateValues) =>
    add.mutate(
      { kind: 'unlisted', title: v.title, addressText: v.addressText, rentKes: v.rentKes, ...(v.description && { description: v.description }), ...(v.landlordName && { landlordName: v.landlordName }), ...(v.landlordPhone && { landlordPhone: v.landlordPhone }) },
      { onSuccess: () => reset() },
    );

  return (
    <form onSubmit={handleSubmit(submit)} noValidate className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('assistedSearch.candidate.title')} error={errors.title?.message}>
          {(id) => <input id={id} className={`${INPUT} w-full`} aria-invalid={errors.title ? true : undefined} {...register('title')} />}
        </Field>
        <Field label={t('assistedSearch.candidate.rentLabel')} error={errors.rentKes?.message}>
          {(id) => <input id={id} type="number" inputMode="numeric" className={`${INPUT} w-full`} aria-invalid={errors.rentKes ? true : undefined} {...register('rentKes')} />}
        </Field>
      </div>
      <Field label={t('assistedSearch.candidate.address')} error={errors.addressText?.message}>
        {(id) => <input id={id} className={`${INPUT} w-full`} aria-invalid={errors.addressText ? true : undefined} {...register('addressText')} />}
      </Field>
      <Field label={t('assistedSearch.candidate.description')} error={errors.description?.message}>
        {(id) => <TextArea id={id} className="min-h-[72px]" {...register('description')} />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('assistedSearch.candidate.landlordName')} error={errors.landlordName?.message}>
          {(id) => <input id={id} className={`${INPUT} w-full`} {...register('landlordName')} />}
        </Field>
        <Field label={t('assistedSearch.candidate.landlordPhone')} hint={t('assistedSearch.candidate.landlordHint')} error={errors.landlordPhone?.message}>
          {(id) => <input id={id} type="tel" className={`${INPUT} w-full`} {...register('landlordPhone')} />}
        </Field>
      </div>
      <Button type="submit" variant="solid" className="w-fit" disabled={add.isPending}>
        {t('assistedSearch.candidate.add')}
      </Button>
    </form>
  );
}

/** Add a unit to a search: one already listed on Azkeja, or one the agent found elsewhere. */
export function AddCandidateForm({ searchId }: { searchId: string }) {
  const { t } = useLanguage();
  const [kind, setKind] = useState<'listed' | 'unlisted'>('listed');
  return (
    <div className="flex flex-col gap-5">
      <div role="group" aria-label={t('assistedSearch.candidate.kind')} className="flex gap-2">
        <Chip selected={kind === 'listed'} onClick={() => setKind('listed')}>
          {t('assistedSearch.candidate.kindListed')}
        </Chip>
        <Chip selected={kind === 'unlisted'} onClick={() => setKind('unlisted')}>
          {t('assistedSearch.candidate.kindUnlisted')}
        </Chip>
      </div>
      {kind === 'listed' ? <ListedForm searchId={searchId} /> : <UnlistedForm searchId={searchId} />}
    </div>
  );
}
