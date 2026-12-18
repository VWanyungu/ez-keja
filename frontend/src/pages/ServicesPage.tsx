import { useId, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import heroUrl from "@/assets/services-hero.png";
import { ServiceCard, serviceGrid } from "@/components/buildings/ServiceCard";
import { FilterPills } from "@/components/search/FilterPills";
import { FiltersButton } from "@/components/search/FiltersButton";
import { ANY } from "@/components/search/options";
import { SearchBar } from "@/components/search/SearchBar";
import { ServicesFilterPanel } from "@/components/services/ServicesFilterPanel";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { LoadingState } from "@/components/shared/LoadingState";
import { usePublicServices } from "@/hooks/queries/use-building-detail";
import { useBuildingSearch } from "@/hooks/queries/use-building-search";
import { useAreas } from "@/hooks/queries/use-reference";
import { useLanguage } from "@/hooks/use-language";
import { selectPromotedProviders } from "@/lib/building-summary";
import { categoryName } from "@/lib/format";
import { cn } from "@/lib/utils";

export default function ServicesPage() {
  const { language, t } = useLanguage();
  const [params, setParams] = useSearchParams();
  // The area is in the URL so a filtered directory survives a refresh and can be shared.
  const areaId = params.get("areaId") ?? undefined;
  const [buildingId, setBuildingId] = useState<string>();
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [text, setText] = useState<string>();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const panelId = useId();

  const { data: areas = [] } = useAreas();
  // shortcut: first 50 buildings only (the API's page cap), enough until an area outgrows it.
  const buildings = useBuildingSearch({ areaId }, 50).data?.pages[0]?.items;
  const query = usePublicServices(areaId);

  const items = useMemo(() => query.data?.items ?? [], [query.data?.items]);
  const categories = query.data?.categories ?? [];
  const promoted = useMemo(() => selectPromotedProviders(items), [items]);
  const needle = text?.toLowerCase();
  const filtered = items.filter(
    (item) =>
      (!categoryId || item.category.id === categoryId) &&
      (!needle ||
        [
          item.name,
          item.description,
          categoryName(item.category, language),
        ].some((v) => v?.toLowerCase().includes(needle))),
  );
  const category = categories.find((c) => c.id === categoryId);
  const categoryLabel = category ? categoryName(category, language) : "";
  const filterCount = [areaId, buildingId, categoryId].filter(Boolean).length;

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
        <img
          src={heroUrl}
          alt=""
          aria-hidden
          className="absolute inset-0 size-full object-cover"
        />
        <div
          aria-hidden
          className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/65 via-[45%] to-black/50 md:to-transparent md:to-[80%]"
        />
        <div className="relative mx-auto max-w-[1280px]">
          <h1 className="text-3xl font-semibold tracking-tight text-white md:text-[44px] md:leading-[48px]">
            {t("services.pageTitle")}
          </h1>
        </div>
      </section>

      <section className="px-4 pb-20 pt-12 md:px-10 lg:px-20">
        <div className="mx-auto flex max-w-[1280px] flex-col gap-10">
          <div className="flex flex-col">
            <div className="flex items-center gap-3">
              <SearchBar
                className="min-w-0 flex-1"
                values={{ q: text }}
                onChange={(next) => setText(next.q)}
                label={t("services.searchLabel")}
                placeholder={t("services.searchPlaceholder")}
              />
              <FiltersButton
                open={filtersOpen}
                count={filterCount}
                controls={panelId}
                onClick={() => setFiltersOpen((open) => !open)}
              />
            </div>
            <div
              id={panelId}
              className={cn(
                "grid transition-[grid-template-rows,opacity,visibility,margin] duration-500 ease-fluid motion-reduce:transition-none",
                filtersOpen
                  ? "mt-4 grid-rows-[1fr] opacity-100"
                  : "invisible pointer-events-none mt-0 grid-rows-[0fr] opacity-0",
              )}
            >
              <div className="min-h-0 overflow-hidden">
                <ServicesFilterPanel
                  areaId={areaId}
                  buildingId={buildingId}
                  categoryId={categoryId}
                  areas={areas}
                  buildings={buildings ?? []}
                  categories={categories}
                  count={filterCount}
                  onArea={selectArea}
                  onBuilding={selectBuilding}
                  onCategory={setCategoryId}
                  onReset={reset}
                  onDone={() => setFiltersOpen(false)}
                />
              </div>
            </div>
            <FilterPills
              className="mt-4"
              pills={[
                ...(areaId
                  ? [
                      {
                        key: "area",
                        label: areas.find((a) => a.id === areaId)?.name ?? "",
                        onRemove: () => selectArea(undefined),
                      },
                    ]
                  : []),
                ...(buildingId
                  ? [
                      {
                        key: "building",
                        label:
                          buildings?.find((b) => b.id === buildingId)?.name ??
                          "",
                        onRemove: () => setBuildingId(undefined),
                      },
                    ]
                  : []),
                ...(categoryId
                  ? [
                      {
                        key: "category",
                        label: categoryLabel,
                        onRemove: () => setCategoryId(null),
                      },
                    ]
                  : []),
              ].filter((pill) => pill.label)}
            />
          </div>

          {query.isPending ? (
            <LoadingState />
          ) : query.isError ? (
            <ErrorState
              message={query.error.message}
              onRetry={() => query.refetch()}
            />
          ) : items.length === 0 ? (
            <EmptyState
              title={t("services.emptyTitle")}
              description={t("services.emptyBody")}
            />
          ) : (
            <>
              <div className="flex flex-col gap-4">
                <h2 className="text-sm font-medium text-muted-foreground">
                  {t("services.promoted")}
                </h2>
                <div className={serviceGrid}>
                  {promoted.map((provider) => (
                    <ServiceCard key={provider.id} provider={provider} />
                  ))}
                </div>
              </div>

              <hr className="border-t border-border/60" />

              <section aria-labelledby="all-services-heading">
                <h2 id="all-services-heading" className="sr-only">
                  {t("services.all")}
                </h2>
                <div className={serviceGrid}>
                  {filtered.map((provider) => (
                    <ServiceCard key={provider.id} provider={provider} />
                  ))}
                </div>
              </section>

              <p className="flex flex-wrap items-center justify-center gap-1.5 text-[13px] text-muted-foreground">
                {t("services.listed")}
                <span className="text-sm font-medium text-foreground">
                  {t("services.contactKhunt")}
                </span>
              </p>
            </>
          )}
        </div>
      </section>
    </>
  );
}
