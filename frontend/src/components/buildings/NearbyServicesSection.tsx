import { useMemo, useState } from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useNearbyServices } from '@/hooks/queries/use-building-detail';
import { useLanguage } from '@/hooks/use-language';
import { selectPromotedProviders } from '@/lib/building-summary';
import { ServiceCard } from '@/components/buildings/ServiceCard';
import { categoryName } from '@/lib/format';

// Radix Select items cannot have an empty value, so "no filter" gets a sentinel.
const ALL_CATEGORIES = 'all';

export function NearbyServicesSection({ areaId }: { areaId: string }) {
  const { language, t } = useLanguage();
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const query = useNearbyServices(areaId);

  const items = useMemo(() => query.data?.items ?? [], [query.data?.items]);
  const categories = useMemo(() => query.data?.categories ?? [], [query.data?.categories]);

  const promoted = useMemo(() => selectPromotedProviders(items), [items]);
  const filtered = useMemo(
    () => (selectedCategoryId ? items.filter((item) => item.category.id === selectedCategoryId) : items),
    [items, selectedCategoryId],
  );

  if (query.isPending || query.isError || items.length === 0) {
    return null;
  }

  return (
    <section
      id="nearby-services"
      aria-labelledby="nearby-services-heading"
      className="px-4 pb-20 pt-8 md:px-10 lg:px-20"
    >
      <div className="mx-auto flex max-w-[1280px] flex-col gap-10">
        <h2
          id="nearby-services-heading"
          className="text-2xl font-semibold tracking-tight text-foreground"
        >
          {t('services.title')}
        </h2>

        <div className="flex flex-col gap-5">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <h3 className="text-lg font-semibold tracking-tight text-foreground">
              {t('services.promoted')}
            </h3>
          </div>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {promoted.map((provider) => (
              <ServiceCard key={provider.id} provider={provider} />
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
            <h3 className="text-lg font-semibold tracking-tight text-foreground">
              {t('services.all')}
            </h3>
            <Select
              value={selectedCategoryId ?? ALL_CATEGORIES}
              onValueChange={(value) => setSelectedCategoryId(value === ALL_CATEGORIES ? null : value)}
            >
              <SelectTrigger
                aria-label={t('services.filterLabel')}
                className="w-auto min-w-[11rem] rounded-xl border border-border bg-card px-3.5 py-2 text-sm text-foreground transition-colors duration-300 ease-fluid hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="end" className="min-w-[12rem]">
                <SelectItem value={ALL_CATEGORIES}>{t('services.allCount', { count: items.length })}</SelectItem>
                {categories.map((cat) => (
                  <SelectItem key={cat.id} value={cat.id}>
                    {categoryName(cat, language)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {filtered.map((provider) => (
              <ServiceCard key={provider.id} provider={provider} />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
