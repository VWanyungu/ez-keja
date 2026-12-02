import { useMemo, useState } from 'react';
import { ListerHero } from '@/components/lister/ListerHero';
import { AccountCard } from '@/components/lister/verification/AccountCard';
import { BuildingsCard } from '@/components/lister/verification/BuildingsCard';
import { accountCase, buildingCase, buildingState, needsEvidence, stateOf, type Target } from '@/components/lister/verification/cases';
import { EvidenceCard } from '@/components/lister/verification/EvidenceCard';
import { ErrorState } from '@/components/shared/ErrorState';
import { LoadingState } from '@/components/shared/LoadingState';
import { Reveal } from '@/components/shared/Reveal';
import { useMyBuildings, useMyVerificationCases } from '@/hooks/queries/use-lister';
import { useAreas } from '@/hooks/queries/use-reference';
import { useLanguage } from '@/hooks/use-language';

export default function VerificationPage() {
  const { t } = useLanguage();
  const casesQuery = useMyVerificationCases();
  const buildingsQuery = useMyBuildings();
  const areas = useAreas();
  const [picked, setPicked] = useState<Target | null>(null);

  const cases = casesQuery.data;
  const buildings = buildingsQuery.data;
  const areaNames = useMemo(() => new Map((areas.data ?? []).map((a) => [a.id, a.name])), [areas.data]);

  // The lister's own ID comes first; otherwise the first building that has nothing filed or was turned down.
  let target: Target | null = picked;
  if (!target && cases && buildings) {
    if (needsEvidence(stateOf(accountCase(cases)))) target = { type: 'account' };
    else {
      const next = buildings.find((b) => needsEvidence(buildingState(buildingCase(cases, b.id), b)));
      if (next) target = { type: 'building', buildingId: next.id };
    }
  }
  const targetBuilding = target?.type === 'building' ? buildings?.find((b) => b.id === target.buildingId) : undefined;

  return (
    <>
      <ListerHero title={t('lister.verification.title')} />
      <div className="px-4 pb-24 md:px-10 lg:px-20">
        <div className="mx-auto max-w-[1280px]">
          {casesQuery.isPending || buildingsQuery.isPending ? (
            <LoadingState />
          ) : !cases || !buildings ? (
            <ErrorState
              onRetry={() => {
                void casesQuery.refetch();
                void buildingsQuery.refetch();
              }}
            />
          ) : (
            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
              <div className="flex flex-col gap-6">
                <Reveal>
                  <AccountCard accountCase={accountCase(cases)} />
                </Reveal>
                <Reveal delay={80}>
                  <BuildingsCard
                    buildings={buildings}
                    cases={cases}
                    areaNames={areaNames}
                    selectedId={target?.type === 'building' ? target.buildingId : undefined}
                    onSelect={setPicked}
                  />
                </Reveal>
              </div>
              <Reveal delay={160} className="lg:sticky lg:top-28">
                {target && (target.type === 'account' || targetBuilding) ? (
                  <EvidenceCard
                    key={target.type === 'account' ? 'account' : target.buildingId}
                    target={target}
                    buildingName={targetBuilding?.name}
                    onSubmitted={() => setPicked(null)}
                  />
                ) : (
                  <p className="rounded-[2rem] bg-card p-8 text-[15px] leading-6 text-muted-foreground shadow-float">{t('lister.verification.allDone')}</p>
                )}
              </Reveal>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
