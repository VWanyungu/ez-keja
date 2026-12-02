import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { EmptyState } from '@/components/shared/EmptyState';
import { Reveal } from '@/components/shared/Reveal';
import { useBulkConfirm } from '@/hooks/queries/use-lister';
import { useAreas, useCurrencies } from '@/hooks/queries/use-reference';
import { useLanguage } from '@/hooks/use-language';
import type { MyBuilding } from '@/types/lister';
import { BuildingCard } from './BuildingCard';
import { BuildingsToolbar } from './BuildingsToolbar';
import { BulkBar } from './BulkBar';
import { countFilters, filterBuildings, parseFilter, type BuildingFilter } from './filters';

/** The filter and search (kept in the URL), the bulk bar and one card per building. */
export function BuildingsBoard({ buildings }: { buildings: MyBuilding[] }) {
  const { t } = useLanguage();
  const [params, setParams] = useSearchParams();
  const filter = parseFilter(params.get('filter'));
  const query = params.get('q') ?? '';
  const { data: areas = [] } = useAreas();
  const { data: currencies = [] } = useCurrencies();
  const bulk = useBulkConfirm();
  // Only ids live here; what they stand for is read from the query data on every render.
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());

  const areaName = (areaId: string) => areas.find((a) => a.id === areaId)?.name ?? '';
  const currencyCode = (currencyId: string) => currencies.find((c) => c.id === currencyId)?.code ?? '';
  const visible = filterBuildings(buildings, filter, query, areaName);
  // Only what the lister can see counts: a search that hides a ticked row also drops it from the bulk confirm.
  const chosen = visible.flatMap((b) => b.spaceTypes).filter((s) => selected.has(s.id) && s.vacantCount > 0);

  const setParam = (key: string, value: string | undefined) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );

  const select = (ids: string[], on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });

  // Each row's count and lastConfirmedAt go back as shown: the server skips any row someone changed since.
  const confirmChosen = () =>
    bulk.mutate(
      chosen.map((s) => ({ spaceTypeId: s.id, lastConfirmedAt: s.lastConfirmedAt, vacantCount: s.vacantCount })),
      { onSuccess: () => setSelected(new Set()) },
    );

  return (
    <div className="flex flex-col gap-6">
      <BuildingsToolbar
        filter={filter}
        counts={countFilters(buildings)}
        onFilterChange={(next: BuildingFilter) => setParam('filter', next === 'all' ? undefined : next)}
        query={query}
        onQueryChange={(next) => setParam('q', next || undefined)}
      />
      {chosen.length > 0 && <BulkBar count={chosen.length} pending={bulk.isPending} onClear={() => setSelected(new Set())} onConfirm={confirmChosen} />}
      {visible.length === 0 ? (
        <EmptyState title={t('lister.buildings.noMatch.title')} description={t('lister.buildings.noMatch.body')} />
      ) : (
        visible.map((building, index) => (
          <Reveal key={building.id} delay={Math.min(index, 4) * 80}>
            <BuildingCard building={building} areaName={areaName(building.areaId)} currencyCode={currencyCode} selected={selected} onSelect={select} />
          </Reveal>
        ))
      )}
    </div>
  );
}
