import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { Chip, Field, TextArea } from '@/components/lister/editor/fields';
import { Button } from '@/components/ui/button';
import { FieldInput, NativeSelect } from '@/components/viewing/NativeSelect';
import { useSaveAd } from '@/hooks/queries/use-ads';
import { usePublicServices } from '@/hooks/queries/use-building-detail';
import { useAreas } from '@/hooks/queries/use-reference';
import { useLanguage } from '@/hooks/use-language';
import { categoryName } from '@/lib/format';
import { providerSchema, toPayload, type ProviderValues } from '@/schemas/ads';
import type { AdProvider } from '@/types/ads';

interface ProviderFormProps {
  provider?: AdProvider;
  onDone: () => void;
}

/** A services-directory provider: name, category, phone, languages, run dates and the areas it serves. Areas can only be added, never removed. */
export function ProviderForm({ provider, onDone }: ProviderFormProps) {
  const { t, language } = useLanguage();
  const areas = useAreas();
  const services = usePublicServices();
  const save = useSaveAd('providers');
  const form = useForm<ProviderValues>({
    resolver: zodResolver(providerSchema(t)),
    defaultValues: {
      name: provider?.name ?? '',
      categoryId: provider?.categoryId ?? '',
      description: provider?.description ?? '',
      phone: provider?.phone ?? '',
      languages: provider?.languages ?? ['en'],
      startsOn: provider?.startsOn ?? '',
      endsOn: provider?.endsOn ?? '',
      areaIds: provider?.areaIds ?? [],
    },
  });
  const { errors, dirtyFields } = form.formState;
  const locked = new Set(provider?.areaIds ?? []);

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={form.handleSubmit((values) => {
        const body = toPayload(values, provider ? (dirtyFields as Record<string, unknown>) : undefined);
        // The API adds the areas it is sent; the ones the provider already has need no resend.
        if (Array.isArray(body.areaIds)) body.areaIds = (body.areaIds as string[]).filter((id) => !locked.has(id));
        if (provider && Object.keys(body).length === 0) return onDone();
        save.mutate({ id: provider?.id, values: body }, { onSuccess: onDone });
      })}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('ads.form.name')} error={errors.name?.message}>
          {(id) => <FieldInput id={id} maxLength={150} aria-invalid={errors.name ? true : undefined} {...form.register('name')} />}
        </Field>
        <Field label={t('ads.form.category')} error={errors.categoryId?.message}>
          {(id) => (
            <NativeSelect id={id} aria-invalid={errors.categoryId ? true : undefined} {...form.register('categoryId')}>
              <option value="">{t('alerts.form.choose')}</option>
              {(services.data?.categories ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {categoryName(c, language)}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field label={t('ads.form.phone')} hint={t('ads.form.phoneHint')} error={errors.phone?.message}>
          {(id) => <FieldInput id={id} type="tel" inputMode="tel" aria-invalid={errors.phone ? true : undefined} {...form.register('phone')} />}
        </Field>
        <Controller
          control={form.control}
          name="languages"
          render={({ field }) => (
            <div role="group" aria-label={t('ads.form.languages')} className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">{t('ads.form.languages')}</span>
              <div className="flex gap-2">
                {(['en', 'sw'] as const).map((code) => {
                  const on = field.value.includes(code);
                  return (
                    <Chip key={code} selected={on} onClick={() => field.onChange(on ? field.value.filter((c) => c !== code) : [...field.value, code])}>
                      {code === 'en' ? 'English' : 'Kiswahili'}
                    </Chip>
                  );
                })}
              </div>
              {errors.languages && <p role="alert" className="text-xs text-destructive">{errors.languages.message}</p>}
            </div>
          )}
        />
        <Field label={t('ads.form.startsOn')}>{(id) => <FieldInput id={id} type="date" {...form.register('startsOn')} />}</Field>
        <Field label={t('ads.form.endsOn')} error={errors.endsOn?.message}>
          {(id) => <FieldInput id={id} type="date" aria-invalid={errors.endsOn ? true : undefined} {...form.register('endsOn')} />}
        </Field>
        <Field label={t('ads.form.description')} error={errors.description?.message} className="sm:col-span-2">
          {(id) => <TextArea id={id} maxLength={1000} className="min-h-[72px]" {...form.register('description')} />}
        </Field>
      </div>
      <Controller
        control={form.control}
        name="areaIds"
        render={({ field }) => (
          <div role="group" aria-label={t('ads.form.areas')} className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">{t('ads.form.areas')}</span>
            <div className="flex flex-wrap gap-2">
              {(areas.data ?? []).map((a) => {
                const on = field.value.includes(a.id);
                return (
                  <Chip key={a.id} selected={on} disabled={locked.has(a.id)} onClick={() => field.onChange(on ? field.value.filter((x) => x !== a.id) : [...field.value, a.id])}>
                    {a.name}
                  </Chip>
                );
              })}
            </div>
            {provider && <p className="text-xs text-muted-foreground">{t('ads.form.areasAddOnly')}</p>}
          </div>
        )}
      />
      <div className="flex gap-3">
        <Button type="submit" variant="solid" className="px-6 py-2.5" disabled={save.isPending}>
          {t('ads.form.save')}
        </Button>
        <Button type="button" variant="ghost" className="px-6 py-2.5" onClick={onDone}>
          {t('reviews.report.cancel')}
        </Button>
      </div>
    </form>
  );
}
