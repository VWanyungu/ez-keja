import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiError } from '@/api/client';
import { BannerSlot } from '@/components/ads/BannerSlot';
import { BuildingCommuteCard } from '@/components/buildings/BuildingCommuteCard';
import { BuildingContactDialog, BuildingGalleryModal } from '@/components/buildings/BuildingMediaModals';
import { DetailPill } from '@/components/buildings/DetailPill';
import { SpaceTypeCard } from '@/components/buildings/SpaceTypeCard';
import { UnitGallery } from '@/components/buildings/UnitGallery';
import { UnitPriceCard } from '@/components/buildings/UnitPriceCard';
import { Breadcrumb } from '@/components/shared/Breadcrumb';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorState } from '@/components/shared/ErrorState';
import { LoadingState } from '@/components/shared/LoadingState';
import { Locked } from '@/components/shared/Locked';
import { Reveal } from '@/components/shared/Reveal';
import { Button } from '@/components/ui/button';
import { VideoTours } from '@/components/videos/VideoTours';
import { BookViewingPanel } from '@/components/viewing/BookViewingPanel';
import { usePublicBuilding, usePublicSpaceType } from '@/hooks/queries/use-building-detail';
import { useContactCall } from '@/hooks/use-contact-call';
import { useLanguage } from '@/hooks/use-language';
import { useShare } from '@/hooks/use-share';
import type { GalleryPhoto } from '@/lib/building-summary';
import { categoryName, formatUpdated } from '@/lib/format';

const icon = (children: React.ReactNode) => (
  <svg viewBox="0 0 20 20" fill="none" className="size-5">
    {children}
  </svg>
);
const stroke = { stroke: 'currentColor', strokeWidth: 1.4 } as const;

export default function UnitDetailPage() {
  const { spaceTypeId } = useParams<{ spaceTypeId: string }>();
  const { language, t } = useLanguage();
  const unitQuery = usePublicSpaceType(spaceTypeId);
  // The building (cached when the visitor came from its page) gives the sibling spaces and the map pin.
  const buildingQuery = usePublicBuilding(unitQuery.data?.building.id);
  const contact = useContactCall(unitQuery.data?.building.id ?? '');
  const { share, copied } = useShare();

  const [galleryStart, setGalleryStart] = useState<number | null>(null);

  if (unitQuery.isPending) return <LoadingState fullPage />;

  if (unitQuery.isError) {
    const err = unitQuery.error;
    const isGone = err instanceof ApiError && (err.status === 404 || err.status === 410);
    return (
      <div className="px-4 pb-24 pt-[152px] md:px-10 lg:px-20">
        <div className="mx-auto max-w-[640px]">
          {isGone ? (
            <EmptyState
              title={t('unit.unavailableTitle')}
              description={t('unit.unavailableBody')}
              action={
                <Button asChild variant="outline">
                  <Link to="/search">{t('building.back')}</Link>
                </Button>
              }
            />
          ) : (
            <ErrorState message={err.message} onRetry={() => unitQuery.refetch()} />
          )}
        </div>
      </div>
    );
  }

  const unit = unitQuery.data;
  const building = buildingQuery.data;
  const photos: GalleryPhoto[] = unit.photos.map((p) => ({ id: p.id, label: 'space', urls: p.urls }));
  const updated = unit.fullyLet ? '' : formatUpdated(unit.lastConfirmedAt ?? null);
  const { access } = unit;
  // Omitted without `access.vacancies`; absent means locked, never zero.
  const vacancyLocked = unit.vacantCount === undefined;
  const managementLabel =
    unit.management.type === 'agent' ? t('building.agentManaged') : t('building.landlordManaged');
  const others = building?.spaceTypes.filter((st) => st.id !== unit.id) ?? [];

  return (
    <>
      {/* Gallery & price card */}
      <section className="px-4 pb-6 pt-[136px] md:px-10 lg:px-20">
        <div className="mx-auto flex max-w-[1280px] flex-col gap-6">
          <Breadcrumb
            items={[
              { label: t('unit.findRental'), to: '/search' },
              { label: unit.building.area.name, to: `/search?areaId=${unit.building.area.id}` },
              { label: unit.building.name, to: `/buildings/${unit.building.id}` },
              { label: unit.name },
            ]}
          />

          <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_400px]">
            <Reveal>
              <UnitGallery
                photos={photos}
                alt={unit.name}
                emptyLabel={t('unit.noPhotos')}
                onOpen={setGalleryStart}
              />
            </Reveal>
            <Reveal delay={120}>
              <UnitPriceCard
                unit={unit}
                copied={copied}
                onCall={() => contact.call(unit, unit.contact)}
                onShare={() => share(unit.name)}
              />
            </Reveal>
          </div>
        </div>
      </section>

      {/* Key facts & sticky commute widget */}
      <section className="px-4 py-10 md:px-10 lg:px-20">
        <div className="mx-auto grid max-w-[1280px] grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-16">
          <div className="flex flex-col gap-8">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {unit.sizeSqm !== null && (
                <DetailPill
                  icon={icon(
                    <>
                      <rect x="3.5" y="3.5" width="13" height="13" rx="2" {...stroke} />
                      <path d="M3.5 8h3M3.5 12h2M8 3.5v3M12 3.5v2" {...stroke} strokeLinecap="round" />
                    </>,
                  )}
                  text={`${unit.sizeSqm} m²`}
                />
              )}

              <DetailPill
                icon={icon(
                  <>
                    <rect x="3" y="3" width="6" height="6" rx="1.2" {...stroke} />
                    <rect x="11" y="3" width="6" height="6" rx="1.2" {...stroke} />
                    <rect x="3" y="11" width="6" height="6" rx="1.2" {...stroke} />
                    <rect x="11" y="11" width="6" height="6" rx="1.2" {...stroke} />
                  </>,
                )}
                text={categoryName(unit.category, language)}
              />

              <DetailPill
                icon={icon(<path d="m5 10.5 3.2 3.2L15 6.8" {...stroke} strokeLinecap="round" strokeLinejoin="round" />)}
                text={
                  vacancyLocked ? (
                    <Locked feature="vacancies" access={access} variant="chip" />
                  ) : unit.fullyLet ? (
                    t('building.fullyLet')
                  ) : (
                    t('building.vacantNow', { count: unit.vacantCount ?? 0 })
                  )
                }
              />

              {vacancyLocked && (
                <DetailPill
                  icon={icon(
                    <>
                      <circle cx="10" cy="10" r="6.8" {...stroke} />
                      <path d="M10 6.2V10l2.5 1.5" {...stroke} strokeLinecap="round" />
                    </>,
                  )}
                  text={
                    <>
                      <span className="font-semibold">{t('building.lastVerified')}</span>
                      <span className="mt-1 block">
                        <Locked feature="vacancies" access={access} variant="chip" />
                      </span>
                    </>
                  }
                />
              )}

              {updated && (
                <DetailPill
                  icon={icon(
                    <>
                      <circle cx="10" cy="10" r="6.8" {...stroke} />
                      <path d="M10 6.2V10l2.5 1.5" {...stroke} strokeLinecap="round" />
                    </>,
                  )}
                  text={<span className={unit.outdated ? 'text-orange' : undefined}>{updated}</span>}
                />
              )}

              <DetailPill
                icon={icon(
                  <>
                    <circle cx="10" cy="7" r="3" {...stroke} />
                    <path d="M4.5 16.5a5.5 5.5 0 0 1 11 0" {...stroke} strokeLinecap="round" />
                  </>,
                )}
                text={
                  <>
                    <span className="font-semibold">{managementLabel}</span>
                    {unit.management.name && (
                      <span className="block font-light text-foreground/70">{unit.management.name}</span>
                    )}
                  </>
                }
              />

              <DetailPill
                icon={icon(
                  <>
                    <path d="M10 2.5 15.8 5v4.5c0 3.7-2.4 6.8-5.8 8-3.4-1.2-5.8-4.3-5.8-8V5L10 2.5Z" {...stroke} strokeLinejoin="round" />
                    <path d="m7.5 10 1.7 1.7 3.3-3.4" {...stroke} strokeLinecap="round" strokeLinejoin="round" />
                  </>,
                )}
                text={
                  unit.verification.building === 'verified'
                    ? t('building.verifiedStatus')
                    : t('building.unverifiedStatus')
                }
              />
            </div>
          </div>

          {building && (
            <BuildingCommuteCard
              buildingId={building.id}
              buildingName={building.name}
              areaName={building.area.name}
              location={building.location}
              className="lg:sticky lg:top-[88px] lg:self-start"
            />
          )}
        </div>
      </section>

      <section className="px-4 py-10 md:px-10 lg:px-20">
        <div className="mx-auto flex max-w-[1280px] flex-col gap-10">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-16">
            <Locked feature="viewing" access={access} variant="panel">
              <BookViewingPanel
                buildingId={unit.building.id}
                spaceTypeId={unit.id}
                spaceTypes={
                  building
                    ? building.spaceTypes.map((st) => ({ id: st.id, name: st.name, vacantCount: st.vacantCount ?? 0 }))
                    : [{ id: unit.id, name: unit.name, vacantCount: unit.vacantCount ?? 0 }]
                }
              />
            </Locked>
          </div>
          <VideoTours buildingId={unit.building.id} unitId={unit.id} videos={unit.videos} />
        </div>
      </section>

      {/* Siblings in the same building */}
      {others.length > 0 && (
        <section className="px-4 pb-16 pt-10 md:px-10 lg:px-20">
          <div className="mx-auto flex max-w-[1280px] flex-col gap-6">
            <h2 className="text-2xl font-semibold tracking-tight text-foreground">
              {t('unit.otherSpaces', { building: unit.building.name })}
            </h2>
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {others.map((st) => (
                <SpaceTypeCard
                  key={st.id}
                  spaceType={st}
                  canCall={Boolean(building?.contact)}
                  access={access}
                  onCall={(target) => contact.call(target, building?.contact ?? null)}
                />
              ))}
            </div>
          </div>
        </section>
      )}

      {galleryStart !== null && (
        <BuildingGalleryModal
          open
          photos={photos}
          initialIndex={galleryStart}
          buildingName={unit.name}
          onClose={() => setGalleryStart(null)}
        />
      )}

      <BannerSlot slot="building_detail" className="mx-auto w-full max-w-[1280px] px-4 pb-10 md:px-10 lg:px-20" />

      {contact.target && (
        <BuildingContactDialog
          open
          contact={unit.contact ?? building?.contact ?? null}
          spaceTypeName={contact.target.name}
          onClose={contact.close}
        />
      )}
    </>
  );
}
