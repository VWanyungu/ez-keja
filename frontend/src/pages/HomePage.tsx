import { Link, useNavigate } from 'react-router-dom';
import heroUrl from '@/assets/hero.jpg';
import { BannerSlot } from '@/components/ads/BannerSlot';
import { BuildingCard } from '@/components/buildings/BuildingCard';
import { AssistedSearchEntry } from '@/components/search/AssistedSearchEntry';
import { SearchPanel } from '@/components/search/SearchPanel';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorState } from '@/components/shared/ErrorState';
import { LoadingState } from '@/components/shared/LoadingState';
import { Reveal } from '@/components/shared/Reveal';
import { Button } from '@/components/ui/button';
import { useBuildingSearch } from '@/hooks/queries/use-building-search';
import { useLanguage } from '@/hooks/use-language';
import { useAreas, useCategories } from '@/hooks/queries/use-reference';
import { filtersToParams, PAGE_SIZE } from '@/lib/search-params';
import type { SearchFilters } from '@/types/search';

export default function HomePage() {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { data: areas = [] } = useAreas();
  const { data: categories = [] } = useCategories();
  const latest = useBuildingSearch({}, PAGE_SIZE);
  const buildings = latest.data?.pages[0]?.items ?? [];
  const access = latest.data?.pages[0]?.access;

  // Picking any filter here is the search: it opens the results with that filter applied.
  const goToResults = (filters: SearchFilters) =>
    navigate({ pathname: '/search', search: filtersToParams(filters).toString() });

  return (
    <>
      <section className="relative min-h-[640px] overflow-hidden px-4 pb-24 pt-40 md:px-10 md:pt-[168px] lg:px-20">
        <div aria-hidden className="absolute inset-0">
          <img src={heroUrl} alt="" className="size-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/55 via-[42%] to-transparent to-[82%]" />
          {/* In dark mode the header text is light, so the bright sky needs a scrim behind it. */}
          <div className="absolute inset-x-0 top-0 hidden h-48 bg-gradient-to-b from-background/80 to-transparent dark:block" />
        </div>
        <div className="relative mx-auto flex w-full max-w-[1280px] flex-col gap-7">
          <h1 className="relative max-w-[680px] text-5xl text-white font-semibold leading-[1.04] tracking-[-0.03em] md:text-[64px]">
            {t('hero.title')}
          </h1>
          <p className="relative max-w-[500px] text-[17px] leading-[26px] text-white/80">{t('hero.body')}</p>
          <Button asChild size="lg" className="relative w-fit py-3 pr-5">
            <Link to="/search">{t('hero.cta')}</Link>
          </Button>
          {/* Above the search form; it takes no space when there is no banner. */}
          <BannerSlot slot="home_top" className="relative" />
        </div>
      </section>

      {/* Zero height, with the panel pulled up by half of its own height: centred on the seam whatever its size. */}
      <div className="relative z-10 hidden h-0 px-4 md:block md:px-10 lg:px-20">
        <SearchPanel
          className="mx-auto max-w-[1280px] -translate-y-1/2"
          values={{}}
          onChange={goToResults}
          areas={areas}
          categories={categories}
        />
      </div>

      <section className="px-4 pb-24 pt-8 md:px-10 md:pt-[72px] lg:px-20">
        <div className="mx-auto flex max-w-[1280px] flex-col gap-6">
          <div className="flex justify-end">
            <Link
              to="/search"
              className="inline-flex items-center gap-1 text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-primary-bright"
            >
              {t('home.seeMore')}
              <svg aria-hidden viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="size-3.5">
                <path d="M4.67 11.33l6.66-6.66M11.33 10.67V4.67h-6" />
              </svg>
            </Link>
          </div>

          {latest.isPending ? (
            <LoadingState />
          ) : latest.isError ? (
            <ErrorState message={latest.error.message} onRetry={() => latest.refetch()} />
          ) : buildings.length === 0 ? (
            <EmptyState title={t('home.emptyTitle')} description={t('home.emptyBody')} />
          ) : (
            <div className="grid grid-cols-1 gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
              {buildings.map((b, i) => (
                <Reveal key={b.id} delay={(i % 3) * 90}>
                  <BuildingCard building={b} access={access} />
                </Reveal>
              ))}
            </div>
          )}

          <AssistedSearchEntry className="mt-8" />
        </div>
      </section>
    </>
  );
}
