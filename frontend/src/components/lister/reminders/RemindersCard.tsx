import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bezel } from '@/components/lister/Bezel';
import { BuildingThumb } from '@/components/lister/BuildingThumb';
import { ArrowUpRightIcon, PinIcon } from '@/components/lister/reminders/icons';
import { ReminderRow } from '@/components/lister/reminders/ReminderRow';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorState } from '@/components/shared/ErrorState';
import { LoadingState } from '@/components/shared/LoadingState';
import { Button, ButtonIcon } from '@/components/ui/button';
import { useBulkConfirm, useConfirmVacantCount, useMarkFullyLet, useMyBuildings } from '@/hooks/queries/use-lister';
import { useAreas } from '@/hooks/queries/use-reference';
import { useLanguage } from '@/hooks/use-language';
import { needsConfirming } from '@/lib/lister';

/**
 * Rows confirmed in this visit stay on screen even though a refetch no longer counts them as outdated.
 * `pending` is a row put back by Undo or by a failed save: still shown, still to confirm.
 */
type RowStatus = 'confirmed' | 'pending';

/** The Bezel card: the lister's outdated space types, grouped by building, to confirm one by one or all at once. */
export function RemindersCard() {
  const { t } = useLanguage();
  const buildings = useMyBuildings();
  const areas = useAreas();
  const confirm = useConfirmVacantCount();
  const markFullyLet = useMarkFullyLet();
  const bulkConfirm = useBulkConfirm();
  const [status, setStatus] = useState<Record<string, RowStatus>>({});
  const [counts, setCounts] = useState<Record<string, number>>({});

  const busy = confirm.isPending || markFullyLet.isPending || bulkConfirm.isPending;
  const markRows = (ids: string[], value: RowStatus) => setStatus((prev) => ({ ...prev, ...Object.fromEntries(ids.map((id) => [id, value])) }));

  const groups = (buildings.data ?? [])
    .map((building) => ({ building, rows: building.spaceTypes.filter((s) => needsConfirming(s) || s.id in status) }))
    .filter((group) => group.rows.length > 0);
  const pending = groups.flatMap((group) => group.rows).filter((s) => status[s.id] !== 'confirmed');

  const countOf = (s: { id: string; vacantCount: number }) => counts[s.id] ?? s.vacantCount;

  // Mark the row confirmed straight away: waiting for the refetch would drop it from the list and bring it back.
  const confirmRow = (id: string, vacantCount: number) => {
    markRows([id], 'confirmed');
    confirm.mutate({ spaceTypeId: id, vacantCount }, { onError: () => markRows([id], 'pending') });
  };

  const confirmAll = () => {
    const ids = pending.map((s) => s.id);
    markRows(ids, 'confirmed');
    bulkConfirm.mutate(
      pending.map((s) => ({ spaceTypeId: s.id, lastConfirmedAt: s.lastConfirmedAt, vacantCount: countOf(s) })),
      {
        onSuccess: ({ skipped }) => {
          // Skipped rows were changed meanwhile: drop our draft so they show what is saved now.
          const skippedIds = skipped.map((s) => s.spaceTypeId);
          markRows(skippedIds, 'pending');
          setCounts((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => !skippedIds.includes(id))));
        },
        onError: () => markRows(ids, 'pending'),
      },
    );
  };

  const areaName = (areaId: string) => areas.data?.find((a) => a.id === areaId)?.name;

  let body: React.ReactNode;
  if (buildings.isPending) body = <LoadingState />;
  else if (buildings.isError) body = <ErrorState onRetry={() => void buildings.refetch()} />;
  else if (groups.length === 0)
    body = (
      <EmptyState
        title={t('lister.reminders.emptyTitle')}
        description={t('lister.reminders.emptyBody')}
        action={
          <Button asChild variant="solid">
            <Link to="/lister/buildings">{t('lister.reminders.goToBuildings')}</Link>
          </Button>
        }
      />
    );
  else
    body = (
      <>
        <div className="flex flex-col gap-8">
          {groups.map(({ building, rows }) => (
            <section key={building.id} className="flex flex-col gap-4" aria-labelledby={`reminder-${building.id}`}>
              <div className="flex items-center gap-4">
                <BuildingThumb photo={building.coverPhoto} name={building.name} className="size-14 rounded-2xl" />
                <div className="flex min-w-0 flex-col gap-1">
                  <h2 id={`reminder-${building.id}`} className="truncate text-lg font-medium leading-6 tracking-tight">
                    {building.name}
                  </h2>
                  <span className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
                    <PinIcon />
                    {areaName(building.areaId)}
                  </span>
                </div>
              </div>
              <ul className="flex flex-col gap-3">
                {rows.map((spaceType) => (
                  <ReminderRow
                    key={spaceType.id}
                    spaceType={spaceType}
                    count={countOf(spaceType)}
                    confirmed={status[spaceType.id] === 'confirmed'}
                    busy={busy}
                    onCountChange={(count) => setCounts((prev) => ({ ...prev, [spaceType.id]: count }))}
                    onConfirm={() => confirmRow(spaceType.id, countOf(spaceType))}
                    onFullyLet={() => markFullyLet.mutate(spaceType.id)}
                    onUndo={() => markRows([spaceType.id], 'pending')}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
        <Button variant="solid" size="lg" className="w-full justify-between" disabled={busy || pending.length === 0} onClick={confirmAll}>
          {t('lister.reminders.confirmAll')}
          <ButtonIcon>
            <ArrowUpRightIcon className="size-3.5" />
          </ButtonIcon>
        </Button>
      </>
    );

  return (
    <Bezel innerClassName="flex flex-col gap-8 p-6 sm:p-12">
      <div className="flex flex-col gap-4">
        <h1 className="text-3xl font-semibold leading-[1.1] tracking-[-0.03em] sm:text-[40px]">{t('lister.reminders.title')}</h1>
      </div>
      {body}
    </Bezel>
  );
}
