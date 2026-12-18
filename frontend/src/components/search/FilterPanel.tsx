import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useLanguage } from '@/hooks/use-language';
import type { MessageKey } from '@/i18n/messages';
import { cn } from '@/lib/utils';
import type { Access } from '@/types/pass';
import type { Area, SpaceCategory } from '@/types/reference';
import type { ManagementType, SearchFilters } from '@/types/search';
import { FilterChip } from './FilterChip';
import { ANY, BEDROOM_FILTERS, countActiveFilters, formatKes, RENT_STEPS } from './options';
import { QuickFilters } from './QuickFilters';
import { SortSelect, VacantOnlySwitch } from './SortAndVacancy';

interface FilterPanelProps {
  values: SearchFilters;
  /** Called on every change: the panel has no apply button, "Done" only closes it. */
  onChange: (next: SearchFilters) => void;
  onDone: () => void;
  areas: Area[];
  categories: SpaceCategory[];
  /** The `access` of the results, for the vacancy switch. */
  access?: Access;
}

const MANAGEMENT: { type: ManagementType; label: MessageKey }[] = [
  { type: 'agent', label: 'more.agent' },
  { type: 'landlord', label: 'more.landlord' },
];

const Label = ({ children }: { children: React.ReactNode }) => (
  <p className="text-sm font-medium text-muted-foreground">{children}</p>
);

const ChipCard = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="flex flex-col gap-3 rounded-3xl bg-card p-5">
    <Label>{title}</Label>
    {children}
  </section>
);

/** A grey pill that holds one select. */
const Pill = ({ children }: { children: React.ReactNode }) => (
  <div className="rounded-full bg-muted px-4 py-2.5">{children}</div>
);

/** The results page's filters: chip cards on top, selects below, then what is applied and a Done button. */
export function FilterPanel({ values, onChange, onDone, areas, categories, access }: FilterPanelProps) {
  const { t } = useLanguage();
  const set = (patch: Partial<SearchFilters>) => onChange({ ...values, ...patch });
  const orAny = (value: string) => (value === ANY ? undefined : value);
  const count = countActiveFilters(values);

  const bedroomCategories = BEDROOM_FILTERS.flatMap(({ code, label }) => {
    const category = categories.find((c) => c.code === code);
    return category ? [{ label: t(label), category }] : [];
  });
  const bedroomValue = bedroomCategories.some((b) => b.category.id === values.categoryId) ? values.categoryId! : ANY;
  // A max rent from a shared link may not be one of the steps; keep it selectable.
  const rentSteps =
    values.maxRent && !RENT_STEPS.includes(values.maxRent)
      ? [...RENT_STEPS, values.maxRent].sort((a, b) => a - b)
      : RENT_STEPS;

  const cells: { label: string; control: React.ReactNode }[] = [
    {
      label: t('field.area'),
      control: (
        <Pill>
          <Select value={values.areaId ?? ANY} onValueChange={(v) => set({ areaId: orAny(v) })}>
            <SelectTrigger aria-label={t('field.area')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY}>{t('option.anyArea')}</SelectItem>
              {areas.map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {a.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Pill>
      ),
    },
    {
      label: t('field.bedrooms'),
      control: (
        <Pill>
          <Select value={bedroomValue} onValueChange={(v) => set({ categoryId: orAny(v) })}>
            <SelectTrigger aria-label={t('field.bedrooms')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY}>{t('option.any')}</SelectItem>
              {bedroomCategories.map(({ label, category }) => (
                <SelectItem key={category.id} value={category.id}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Pill>
      ),
    },
    {
      label: t('field.maxRent'),
      control: (
        <Pill>
          <Select
            value={values.maxRent ? String(values.maxRent) : ANY}
            onValueChange={(v) => set({ maxRent: v === ANY ? undefined : Number(v) })}
          >
            <SelectTrigger aria-label={t('field.maxRent')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY}>{t('option.noLimit')}</SelectItem>
              {rentSteps.map((n) => (
                <SelectItem key={n} value={String(n)}>
                  {formatKes(n)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Pill>
      ),
    },
    {
      label: t('filters.sortBy'),
      control: (
        <Pill>
          <SortSelect values={values} onChange={onChange} />
        </Pill>
      ),
    },
    ...(access
      ? [
          {
            label: t('filters.availability'),
            control: (
              <div className="py-2.5">
                <VacantOnlySwitch values={values} onChange={onChange} access={access} />
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="flex flex-col gap-3 rounded-3xl bg-accent p-3">
      <div className="grid gap-3 md:grid-cols-3">
        <ChipCard title={t('field.houseType')}>
          <QuickFilters wrap values={values} onChange={onChange} categories={categories} />
        </ChipCard>
        <ChipCard title={t('more.managedBy')}>
          {/* The API filters on one manager at a time, so picking one clears the other. */}
          <div className="flex flex-wrap gap-2">
            {MANAGEMENT.map(({ type, label }) => (
              <FilterChip
                key={type}
                selected={values.management === type}
                onClick={() => set({ management: values.management === type ? undefined : type })}
              >
                {t(label)}
              </FilterChip>
            ))}
          </div>
        </ChipCard>
        <ChipCard title={t('more.trust')}>
          <div className="flex flex-wrap gap-2">
            <FilterChip
              selected={values.verifiedOnly === true}
              onClick={() => set({ verifiedOnly: values.verifiedOnly ? undefined : true })}
            >
              {t('more.verified')}
            </FilterChip>
          </div>
        </ChipCard>
      </div>

      <div className="grid gap-x-0 gap-y-6 rounded-3xl bg-card p-5 md:grid-cols-3">
        {cells.map(({ label, control }, i) => (
          <div
            key={label}
            className={cn(
              'flex min-w-0 flex-col gap-2',
              i % 3 !== 0 && 'md:border-l md:border-line md:pl-6',
              i % 3 !== 2 && 'md:pr-6',
            )}
          >
            <Label>{label}</Label>
            {control}
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between gap-4 px-3 pb-1 pt-0.5">
        <span className="text-sm text-muted-foreground">
          {count === 0 ? t('filters.none') : count === 1 ? t('filters.appliedOne') : t('filters.appliedMany', { count })}
        </span>
        <Button type="button" variant="outline" onClick={onDone}>
          {t('filters.done')}
        </Button>
      </div>
    </div>
  );
}
