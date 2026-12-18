import { useId } from 'react';
import { GatedAction } from '@/components/shared/GatedAction';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useLanguage } from '@/hooks/use-language';
import { cn } from '@/lib/utils';
import type { Access } from '@/types/pass';
import type { SearchFilters, SearchSort } from '@/types/search';

interface PieceProps {
  values: SearchFilters;
  onChange: (next: SearchFilters) => void;
}

/** The sort order. The caller supplies any visible label; the trigger is named for screen readers. */
export function SortSelect({ values, onChange, className }: PieceProps & { className?: string }) {
  const { t } = useLanguage();
  return (
    <Select
      value={values.sort ?? 'updated'}
      onValueChange={(sort) => onChange({ ...values, sort: sort === 'updated' ? undefined : (sort as SearchSort) })}
    >
      <SelectTrigger aria-label={t('sort.label')} className={className}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="start" className="min-w-[11rem]">
        <SelectItem value="updated">{t('sort.updated')}</SelectItem>
        <SelectItem value="rent_asc">{t('sort.rentAsc')}</SelectItem>
        <SelectItem value="rent_desc">{t('sort.rentDesc')}</SelectItem>
      </SelectContent>
    </Select>
  );
}

/** Hide buildings with no vacancy (the API's default for a pass holder). A lock link for anyone without the pass. */
export function VacantOnlySwitch({ values, onChange, access }: PieceProps & { access?: Access }) {
  const { t } = useLanguage();
  const id = useId();
  if (!access) return null;
  return (
    <GatedAction feature="vacancies" access={access} lockedLabel={t('search.vacantOnlyLocked')}>
      <span className="flex items-center gap-2.5">
        <label htmlFor={id} className="cursor-pointer select-none text-sm text-foreground">
          {t('search.vacantOnly')}
        </label>
        <Switch
          id={id}
          checked={values.vacantOnly !== false}
          onCheckedChange={(on) => onChange({ ...values, vacantOnly: on ? undefined : false })}
        />
      </span>
    </GatedAction>
  );
}

/** Both in one row, for the mobile sheet. */
export function SortAndVacancy({ values, onChange, access, className }: PieceProps & { access?: Access; className?: string }) {
  const { t } = useLanguage();
  return (
    <div className={cn('flex flex-wrap items-center justify-between gap-x-6 gap-y-3', className)}>
      <div className="flex items-center gap-2">
        <span className="text-sm text-muted-foreground">{t('sort.label')}</span>
        <SortSelect values={values} onChange={onChange} className="w-auto gap-1.5" />
      </div>
      <VacantOnlySwitch values={values} onChange={onChange} access={access} />
    </div>
  );
}
