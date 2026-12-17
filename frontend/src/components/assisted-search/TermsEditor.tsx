import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { INPUT } from '@/components/assisted-search/fields';
import { Field, TextArea } from '@/components/lister/editor/fields';
import { Button } from '@/components/ui/button';
import { usePublishTerms, useTermsVersions } from '@/hooks/queries/use-assisted-search';
import { useFormat } from '@/hooks/use-format';
import { useLanguage } from '@/hooks/use-language';
import { formatKes } from '@/lib/kes';
import { createTermsSchema, type TermsInputValues, type TermsValues } from '@/schemas/assisted-search';
import type { AssistedTerms } from '@/types/assisted-search';
import { Gate } from './PageFrame';

function Editor({ latest }: { latest?: AssistedTerms }) {
  const { t } = useLanguage();
  const publish = usePublishTerms();
  const resolver = useMemo(() => zodResolver(createTermsSchema(t)), [t]);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<TermsInputValues, unknown, TermsValues>({
    resolver,
    defaultValues: {
      version: '',
      priceKes: latest?.priceKes ?? 1500,
      refundKes: latest?.refundKes ?? 1000,
      maxViewings: latest?.maxViewings ?? 3,
      windowDays: latest?.windowDays ?? 7,
      bodyEn: latest?.bodyEn ?? '',
      bodySw: latest?.bodySw ?? '',
    },
  });
  const num = (name: 'priceKes' | 'refundKes' | 'maxViewings' | 'windowDays', label: string) => (
    <Field label={label} error={errors[name]?.message}>
      {(id) => <input id={id} type="number" inputMode="numeric" className={`${INPUT} w-full`} aria-invalid={errors[name] ? true : undefined} {...register(name)} />}
    </Field>
  );

  return (
    <form onSubmit={handleSubmit((v) => publish.mutate(v, { onSuccess: () => reset({ ...v, version: '' }) }))} noValidate className="flex flex-col gap-4">
      <p className="text-sm leading-6 text-muted-foreground">{t('assistedSearch.settings.termsHint')}</p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Field label={t('assistedSearch.settings.version')} error={errors.version?.message}>
          {(id) => <input id={id} className={`${INPUT} w-full`} aria-invalid={errors.version ? true : undefined} {...register('version')} />}
        </Field>
        {num('priceKes', t('assistedSearch.settings.price'))}
        {num('refundKes', t('assistedSearch.settings.refund'))}
        {num('maxViewings', t('assistedSearch.settings.maxViewings'))}
        {num('windowDays', t('assistedSearch.settings.windowDays'))}
      </div>
      <Field label={t('assistedSearch.settings.bodyEn')} error={errors.bodyEn?.message}>
        {(id) => <TextArea id={id} maxLength={4000} className="min-h-[140px]" {...register('bodyEn')} />}
      </Field>
      <Field label={t('assistedSearch.settings.bodySw')} error={errors.bodySw?.message}>
        {(id) => <TextArea id={id} maxLength={4000} className="min-h-[140px]" {...register('bodySw')} />}
      </Field>
      <Button type="submit" variant="solid" className="w-fit" disabled={publish.isPending}>
        {t('assistedSearch.settings.publish')}
      </Button>
    </form>
  );
}

/** Terms are append-only: publishing a version replaces the current one for new searches, and accepted agreements keep theirs. */
export function TermsEditor() {
  const { t } = useLanguage();
  const format = useFormat();
  const versions = useTermsVersions();
  return (
    <Gate query={versions} data={versions.data}>
      {(list) => (
        <div className="flex flex-col gap-6">
          <Editor key={list[0]?.id ?? 'none'} latest={list[0]} />
          {list.length > 0 && (
            <div className="flex flex-col gap-3">
              <h3 className="text-sm font-medium">{t('assistedSearch.settings.versions')}</h3>
              <ul className="flex flex-col gap-2 text-sm">
                {list.map((v) => (
                  <li key={v.id} className="flex flex-wrap justify-between gap-x-4 rounded-xl bg-muted px-4 py-2.5">
                    <span className="font-medium">{v.version}</span>
                    <span className="text-muted-foreground">
                      {formatKes(v.priceKes)} / {formatKes(v.refundKes)} · {format.date(v.effectiveAt)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Gate>
  );
}
