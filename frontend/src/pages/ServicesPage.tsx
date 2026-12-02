import { useMemo, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import heroUrl from '@/assets/services-hero.png';
import { ServiceCard } from '@/components/buildings/ServiceCard';
import { ANY } from '@/components/search/options';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorState } from '@/components/shared/ErrorState';
import { LoadingState } from '@/components/shared/LoadingState';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { usePublicServices } from '@/hooks/queries/use-building-detail';
import { useBuildingSearch } from '@/hooks/queries/use-building-search';
import { useAreas } from '@/hooks/queries/use-reference';
import { useLanguage } from '@/hooks/use-language';
import { selectPromotedProviders } from '@/lib/building-summary';
import { categoryName } from '@/lib/format';

// Same field styling as the landing-page search panel (SearchFields).
function DockField({
  label,
  value,
  onValueChange,
  children,
}: {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-0.5 px-5 py-2">
      <span className="text-xs font-medium leading-4 text-muted-foreground">{label}</span>
      <Select value={value} onValueChange={onValueChange}>
        <SelectTrigger aria-label={label} className="h-5">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>{children}</SelectContent>
      </Select>
    </div>
  );
}

const ResetIcon = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.75}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
    className="size-3.5 transition-transform duration-500 ease-fluid group-hover:-rotate-90"
  >
    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
    <path d="M3 3v5h5" />
  </svg>
);

const cardGrid = 'grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-4';

const Divider = () => <div aria-hidden className="hidden h-9 w-px shrink-0 bg-line md:block" />;

export default function ServicesPage() {
  const { language, t } = useLanguage();
  const [params, setParams] = useSearchParams();
  // The area is in the URL so a filtered directory survives a refresh and can be shared.
  const areaId = params.get('areaId') ?? undefined;
  const [buildingId, setBuildingId] = useState<string>();
  const [categoryId, setCategoryId] = useState<string | null>(null);

  const { data: areas = [] } = useAreas();
  // shortcut: first 50 buildings only (the API's page cap), enough until an area outgrows it.
  const buildings = useBuildingSearch({ areaId }, 50).data?.pages[0]?.items;
  const query = usePublicServices(areaId);

  const items = useMemo(() => query.data?.items ?? [], [query.data?.items]);
  const categories = query.data?.categories ?? [];
  const promoted = useMemo(() => selectPromotedProviders(items), [items]);
  const filtered = categoryId ? items.filter((item) => item.category.id === categoryId) : items;
  const hasFilters = Boolean(areaId || buildingId || categoryId);

  // Every change applies at once. The services API is per area, so a new area drops the building and category.
  const selectArea = (next: string | undefined) => {
    setParams(next ? { areaId: next } : {}, { replace: true });
    setBuildingId(undefined);
    setCategoryId(null);
  };

  // Picking a building selects the area it sits in.
  const selectBuilding = (id: string) => {
    if (id === ANY) return setBuildingId(undefined);
    const building = buildings?.find((b) => b.id === id);
    if (building && building.area.id !== areaId) selectArea(building.area.id);
    setBuildingId(id);
  };

  const reset = () => selectArea(undefined);

  return (
    <>
      <section className="relative overflow-hidden px-4 pb-12 pt-[156px] md:px-10 lg:px-20">
        <img src={heroUrl} alt="" aria-hidden className="absolute inset-0 size-full object-cover" />
        <div
          aria-hidden
          className="absolute inset-0 bg-gradient-to-r from-background/95 via-background/75 via-[45%] to-background/60 md:to-transparent md:to-[80%]"
        />
        <div className="relative mx-auto max-w-[1280px]">
          <h1 className="text-3xl font-semibold tracking-tight text-foreground md:text-[44px] md:leading-[48px]">
            {t('services.pageTitle')}
          </h1>
        </div>
      </section>

      <section className="px-4 pb-20 pt-12 md:px-10 lg:px-20">
        <div className="mx-auto flex max-w-[1280px] flex-col gap-10">
          <div className="relative mb-8">
            <div className="flex flex-col gap-1 rounded-3xl bg-muted p-3 shadow-float md:flex-row md:items-center md:gap-0">
              <DockField
                label={t('services.location')}
                value={areaId ?? ANY}
                onValueChange={(v) => selectArea(v === ANY ? undefined : v)}
              >
                <SelectItem value={ANY}>{t('services.allAreas')}</SelectItem>
                {areas.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name}
                  </SelectItem>
                ))}
              </DockField>
              <Divider />
              <DockField
                label={t('services.building')}
                value={buildings?.some((b) => b.id === buildingId) ? buildingId! : ANY}
                onValueChange={selectBuilding}
              >
                <SelectItem value={ANY}>{t('services.allBuildings')}</SelectItem>
                {buildings?.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name}
                  </SelectItem>
                ))}
              </DockField>
              <Divider />
              <DockField
                label={t('services.category')}
                value={categories.some((c) => c.id === categoryId) ? categoryId! : ANY}
                onValueChange={(v) => setCategoryId(v === ANY ? null : v)}
              >
                <SelectItem value={ANY}>{t('services.all')}</SelectItem>
                {categories.map((cat) => (
                  <SelectItem key={cat.id} value={cat.id}>
                    {categoryName(cat, language)}
                  </SelectItem>
                ))}
              </DockField>
            </div>
            {/* Hangs in the gap under the filter, so it appearing never shifts the list. */}
            {hasFilters && (
              <button
                type="button"
                onClick={reset}
                className="group absolute left-3 top-full mt-4 inline-flex items-center gap-2 rounded-full bg-muted px-4 py-2 text-xs font-medium text-muted-foreground transition-colors duration-500 ease-fluid animate-in fade-in-0 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:animate-none"
              >
                <ResetIcon />
                {t('services.reset')}
              </button>
            )}
          </div>

          {query.isPending ? (
            <LoadingState />
          ) : query.isError ? (
            <ErrorState message={query.error.message} onRetry={() => query.refetch()} />
          ) : items.length === 0 ? (
            <EmptyState title={t('services.emptyTitle')} description={t('services.emptyBody')} />
          ) : (
            <>
              <div className="flex flex-col gap-4">
                <h2 className="text-sm font-medium text-muted-foreground">{t('services.promoted')}</h2>
                <div className={cardGrid}>
                  {promoted.map((provider) => (
                    <ServiceCard key={provider.id} provider={provider} />
                  ))}
                </div>
              </div>

              <hr className="border-t border-border/60" />

              <section aria-labelledby="all-services-heading">
                <h2 id="all-services-heading" className="sr-only">
                  {t('services.all')}
                </h2>
                <div className={cardGrid}>
                  {filtered.map((provider) => (
                    <ServiceCard key={provider.id} provider={provider} />
                  ))}
                </div>
              </section>

              <p className="flex flex-wrap items-center justify-center gap-1.5 text-[13px] text-muted-foreground">
                {t('services.listed')}
                <Link to="/register" className="text-sm font-medium text-primary hover:underline">
                  {t('services.contactKhunt')}
                </Link>
              </p>
            </>
          )}
        </div>
      </section>
    </>
  );
}
