import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiError } from '@/api/client';
import { BuildingBanner } from '@/components/buildings/BuildingBanner';
import { BuildingCard } from '@/components/buildings/BuildingCard';
import { BuildingCommuteCard } from '@/components/buildings/BuildingCommuteCard';
import {
  BuildingContactDialog,
  BuildingGalleryModal,
  BuildingLocationModal,
} from '@/components/buildings/BuildingMediaModals';
import { DetailPill } from '@/components/buildings/DetailPill';
import { NearbyServicesSection } from '@/components/buildings/NearbyServicesSection';
import { SpaceTypeCard } from '@/components/buildings/SpaceTypeCard';
import { Breadcrumb } from '@/components/shared/Breadcrumb';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorState } from '@/components/shared/ErrorState';
import { LoadingState } from '@/components/shared/LoadingState';
import { Button } from '@/components/ui/button';
import { usePublicBuilding, useRecordContactEvent } from '@/hooks/queries/use-building-detail';
import { useBuildingSearch } from '@/hooks/queries/use-building-search';
import { useLanguage } from '@/hooks/use-language';
import { collectBuildingPhotos, formatMoney, startingRentLabel } from '@/lib/building-summary';
import { formatUpdated } from '@/lib/format';
import type { PublicBuildingPage, PublicSpaceType } from '@/types/building';

function MoreInArea({ building }: { building: PublicBuildingPage }) {
  const { t } = useLanguage();
  const areaSearch = useBuildingSearch({ areaId: building.area.id }, 4);
  const sameAreaPeers = useMemo(
    () => (areaSearch.data?.pages[0]?.items ?? []).filter((b) => b.id !== building.id).slice(0, 3),
    [areaSearch.data, building.id],
  );
  const needsFallback = areaSearch.isSuccess && sameAreaPeers.length < 3;
  const fallbackSearch = useBuildingSearch({}, 6);
  const peers = useMemo(() => {
    if (sameAreaPeers.length >= 3 || !needsFallback) return sameAreaPeers;
    const seen = new Set([building.id, ...sameAreaPeers.map((b) => b.id)]);
    const extra = (fallbackSearch.data?.pages[0]?.items ?? []).filter((b) => !seen.has(b.id));
    return [...sameAreaPeers, ...extra].slice(0, 3);
  }, [sameAreaPeers, needsFallback, fallbackSearch.data, building.id]);

  if (peers.length === 0) return null;

  const onlySameArea = peers.length === sameAreaPeers.length;
  const heading = onlySameArea
    ? t('building.moreInArea', { area: building.area.name })
    : t('building.relatedBuildings');

  return (
    <section className="px-4 pb-12 pt-10 md:px-10 lg:px-20">
      <div className="mx-auto flex max-w-[1280px] flex-col gap-6">
        <h2 className="text-2xl font-semibold tracking-tight text-foreground">{heading}</h2>
        <div className="grid grid-cols-1 gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          {peers.map((peer) => (
            <BuildingCard key={peer.id} building={peer} />
          ))}
        </div>
      </div>
    </section>
  );
}

export default function BuildingDetailPage() {
  const { buildingId } = useParams<{ buildingId: string }>();
  const { t } = useLanguage();
  const buildingQuery = usePublicBuilding(buildingId);
  const contactMutation = useRecordContactEvent(buildingId ?? '');

  const [galleryOpen, setGalleryOpen] = useState(false);
  const [galleryStart, setGalleryStart] = useState(0);
  const [mapOpen, setMapOpen] = useState(false);
  const [contactTarget, setContactTarget] = useState<PublicSpaceType | null>(null);

  if (buildingQuery.isPending) {
    return <LoadingState fullPage />;
  }

  if (buildingQuery.isError) {
    const err = buildingQuery.error;
    const isGone = err instanceof ApiError && (err.status === 404 || err.status === 410);
    return (
      <div className="px-4 pb-24 pt-[152px] md:px-10 lg:px-20">
        <div className="mx-auto max-w-[640px]">
          {isGone ? (
            <EmptyState
              title={t('building.unavailableTitle')}
              description={t('building.unavailableBody')}
              action={
                <Button asChild variant="outline">
                  <Link to="/search">{t('building.back')}</Link>
                </Button>
              }
            />
          ) : (
            <ErrorState message={err.message} onRetry={() => buildingQuery.refetch()} />
          )}
        </div>
      </div>
    );
  }

  const building = buildingQuery.data;
  const photos = collectBuildingPhotos(building);
  const totalVacant = building.spaceTypes.reduce((sum, st) => sum + st.vacantCount, 0);
  const starting = startingRentLabel(building.spaceTypes);
  const lastConfirmed = formatUpdated(building.latestUpdate);
  const managementLabel =
    building.management.type === 'agent' ? t('building.agentManaged') : t('building.landlordManaged');

  const handleCall = (st: PublicSpaceType) => {
    setContactTarget(st);
    contactMutation.mutate(st.id);
  };

  return (
    <>
      <BuildingBanner
        building={building}
        photos={photos}
        onOpenGallery={(start = 0) => {
          setGalleryStart(start);
          setGalleryOpen(true);
        }}
        onOpenMap={() => setMapOpen(true)}
      />

      <div className="px-4 pt-6 md:px-10 lg:px-20">
        <Breadcrumb
          className="mx-auto max-w-[1280px]"
          items={[
            { label: t('unit.findRental'), to: '/search' },
            { label: building.area.name, to: `/search?areaId=${building.area.id}` },
            { label: building.name },
          ]}
        />
      </div>

      {/* About, key facts & sticky commute widget */}
      <section className="px-4 pb-12 pt-8 md:px-10 lg:px-20">
        <div className="mx-auto grid max-w-[1280px] grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-16">
          <div className="flex flex-col gap-8">
            <p className="text-[17px] leading-[26px] text-foreground/85">
              {building.description ?? t('building.noDescription')}
            </p>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
              <DetailPill
                icon={
                  <svg viewBox="0 0 20 20" fill="none" className="size-5">
                    <path d="M10 17.5s5.5-4.7 5.5-9.2a5.5 5.5 0 1 0-11 0c0 4.5 5.5 9.2 5.5 9.2Z" stroke="currentColor" strokeWidth="1.4" />
                    <circle cx="10" cy="8.3" r="1.8" stroke="currentColor" strokeWidth="1.4" />
                  </svg>
                }
                text={building.area.name}
              />

              <DetailPill
                icon={
                  <svg viewBox="0 0 20 20" fill="none" className="size-5">
                    <rect x="3" y="3" width="6" height="6" rx="1.2" stroke="currentColor" strokeWidth="1.4" />
                    <rect x="11" y="3" width="6" height="6" rx="1.2" stroke="currentColor" strokeWidth="1.4" />
                    <rect x="3" y="11" width="6" height="6" rx="1.2" stroke="currentColor" strokeWidth="1.4" />
                    <rect x="11" y="11" width="6" height="6" rx="1.2" stroke="currentColor" strokeWidth="1.4" />
                  </svg>
                }
                text={
                  <>
                    <span className="font-semibold">
                      {building.spaceTypes.length === 1
                        ? t('building.summaryOneType')
                        : t('building.summaryTypes', { total: building.spaceTypes.length })}
                    </span>
                    <span className="block font-light text-foreground/70">
                      {t('building.summaryVacant', { vacant: totalVacant })}
                    </span>
                  </>
                }
              />

              <DetailPill
                icon={
                  <svg viewBox="0 0 20 20" fill="none" className="size-5">
                    <circle cx="10" cy="7" r="3" stroke="currentColor" strokeWidth="1.4" />
                    <path d="M4.5 16.5a5.5 5.5 0 0 1 11 0" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                  </svg>
                }
                text={
                  <>
                    <span className="font-semibold">{managementLabel}</span>
                    {building.management.name && (
                      <span className="block font-light text-foreground/70">{building.management.name}</span>
                    )}
                  </>
                }
              />

              <DetailPill
                icon={
                  <svg viewBox="0 0 20 20" fill="none" className="size-5">
                    <path d="M10 2.5 15.8 5v4.5c0 3.7-2.4 6.8-5.8 8-3.4-1.2-5.8-4.3-5.8-8V5L10 2.5Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
                    <path d="m7.5 10 1.7 1.7 3.3-3.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                }
                text={
                  building.verification.building === 'verified'
                    ? t('building.verifiedStatus')
                    : t('building.unverifiedStatus')
                }
              />

              {lastConfirmed && (
                <DetailPill
                  icon={
                    <svg viewBox="0 0 20 20" fill="none" className="size-5">
                      <circle cx="10" cy="10" r="6.8" stroke="currentColor" strokeWidth="1.4" />
                      <path d="M10 6.2V10l2.5 1.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                    </svg>
                  }
                  text={lastConfirmed}
                />
              )}

              <DetailPill
                icon={
                  <svg viewBox="0 0 20 20" fill="none" className="size-5">
                    <rect x="2.8" y="4.8" width="14.4" height="10.4" rx="2" stroke="currentColor" strokeWidth="1.4" />
                    <circle cx="10" cy="10" r="2.1" stroke="currentColor" strokeWidth="1.4" />
                  </svg>
                }
                text={
                  starting
                    ? t('building.startingFrom', { amount: formatMoney(starting.currencyCode, starting.amount) })
                    : t('card.rentOnInterest')
                }
              />
            </div>
          </div>

          <BuildingCommuteCard
            buildingId={building.id}
            buildingName={building.name}
            areaName={building.area.name}
            location={building.location}
            className="lg:sticky lg:top-[88px] lg:self-start"
          />
        </div>
      </section>

      {/* Available spaces */}
      <section className="px-4 py-10 md:px-10 lg:px-20">
        <div className="mx-auto flex max-w-[1280px] flex-col gap-6">
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">{t('building.availableSpaces')}</h2>

          {building.spaceTypes.length === 0 ? (
            <EmptyState title={t('building.noSpaces')} />
          ) : (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {building.spaceTypes.map((st) => (
                <SpaceTypeCard
                  key={st.id}
                  spaceType={st}
                  canCall={Boolean(building.contact)}
                  onCall={handleCall}
                />
              ))}
            </div>
          )}
        </div>
      </section>

      <MoreInArea building={building} />
      <NearbyServicesSection areaId={building.area.id} />

      {galleryOpen && (
        <BuildingGalleryModal
          open
          photos={photos}
          initialIndex={galleryStart}
          buildingName={building.name}
          onClose={() => setGalleryOpen(false)}
        />
      )}

      {mapOpen && (
        <BuildingLocationModal
          open
          buildingName={building.name}
          areaName={building.area.name}
          location={building.location}
          onClose={() => setMapOpen(false)}
        />
      )}

      {contactTarget && (
        <BuildingContactDialog
          open
          contact={building.contact}
          spaceTypeName={contactTarget.name}
          onClose={() => setContactTarget(null)}
        />
      )}
    </>
  );
}
