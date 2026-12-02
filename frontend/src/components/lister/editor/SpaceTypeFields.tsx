import { Controller, useWatch, type UseFormReturn } from 'react-hook-form';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useLanguage } from '@/hooks/use-language';
import { categoryName } from '@/lib/format';
import type { SpaceTypeFormValues } from '@/schemas/lister';
import type { Currency, SpaceCategory } from '@/types/reference';
import { Chip, FIELD, Field, SELECT_TRIGGER } from './fields';

interface SpaceTypeFieldsProps {
  form: UseFormReturn<SpaceTypeFormValues>;
  categories: SpaceCategory[];
  currencies: Currency[];
}

// An empty box is "no value" (null) rather than 0, so a missing rent is caught instead of saved as zero.
const optionalNumber = (value: unknown) => (value === '' || value === null ? null : Number(value));
const money = (value: unknown) => (value === '' || value === null ? 0 : Number(value));

/** Name, size, category, rent mode, currency, rent and deposit of one space type. */
export function SpaceTypeFields({ form, categories, currencies }: SpaceTypeFieldsProps) {
  const { t, language } = useLanguage();
  const { register, control, formState } = form;
  const { errors } = formState;
  const rentMode = useWatch({ control, name: 'rentMode' });

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-6 sm:grid-cols-3 sm:gap-x-4">
        <Field label={t('lister.editor.space.name')} error={errors.name?.message} className="sm:col-span-2">
          {(id) => <Input id={id} autoComplete="off" aria-invalid={errors.name ? true : undefined} className={FIELD} {...register('name')} />}
        </Field>
        <Field label={t('lister.editor.space.sizeLabel')} error={errors.sizeSqm?.message}>
          {(id) => <Input id={id} type="number" inputMode="decimal" min={0} step="any" aria-invalid={errors.sizeSqm ? true : undefined} className={FIELD} {...register('sizeSqm', { setValueAs: optionalNumber })} />}
        </Field>
      </div>

      <div className="flex flex-col gap-2">
        <span id="space-category" className="text-sm font-medium">
          {t('lister.editor.space.category')}
        </span>
        <Controller
          control={control}
          name="categoryId"
          render={({ field }) => (
            <div role="group" aria-labelledby="space-category" className="flex flex-wrap gap-2">
              {categories.map((c) => (
                <Chip key={c.id} selected={field.value === c.id} onClick={() => field.onChange(c.id)}>
                  {categoryName(c, language)}
                </Chip>
              ))}
            </div>
          )}
        />
        {errors.categoryId && (
          <p role="alert" className="text-xs text-destructive">
            {errors.categoryId.message}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <span id="space-rent-mode" className="text-sm font-medium">
          {t('lister.editor.space.rent')}
        </span>
        <Controller
          control={control}
          name="rentMode"
          render={({ field }) => (
            <div role="group" aria-labelledby="space-rent-mode" className="flex flex-wrap gap-2">
              <Chip selected={field.value === 'fixed'} onClick={() => field.onChange('fixed')}>
                {t('lister.editor.space.showRent')}
              </Chip>
              <Chip selected={field.value === 'on_interest'} onClick={() => field.onChange('on_interest')}>
                {t('card.rentOnInterest')}
              </Chip>
            </div>
          )}
        />
      </div>

      <div className="grid gap-6 sm:grid-cols-[110px_1fr_1fr] sm:gap-x-4">
        <Field label={t('lister.editor.space.currency')} error={errors.currencyId?.message}>
          {(id) => (
            <Controller
              control={control}
              name="currencyId"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id={id} className={SELECT_TRIGGER}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {currencies.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.code}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          )}
        </Field>
        {rentMode === 'fixed' ? (
          <Field label={t('lister.editor.space.rentAmount')} error={errors.rentAmount?.message}>
            {(id) => <Input id={id} type="number" inputMode="decimal" min={0} step="any" aria-invalid={errors.rentAmount ? true : undefined} className={FIELD} {...register('rentAmount', { setValueAs: optionalNumber })} />}
          </Field>
        ) : null}
        <Field label={t('lister.editor.space.deposit')} error={errors.depositAmount?.message}>
          {(id) => <Input id={id} type="number" inputMode="decimal" min={0} step="any" aria-invalid={errors.depositAmount ? true : undefined} className={FIELD} {...register('depositAmount', { setValueAs: money })} />}
        </Field>
      </div>
    </div>
  );
}
