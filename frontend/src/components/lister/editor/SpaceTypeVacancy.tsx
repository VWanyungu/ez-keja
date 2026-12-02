import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/api/query-keys';
import { ConfirmedLine } from '@/components/lister/ConfirmedLine';
import { VacantStepper } from '@/components/lister/VacantStepper';
import { useConfirmVacantCount, useSetVacantCount } from '@/hooks/queries/use-lister';
import { useLanguage } from '@/hooks/use-language';
import type { SpaceType } from '@/types/lister';
import { daysSince, freshnessOf } from './dates';

interface VacantNowProps {
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  children?: React.ReactNode;
}

/** The "Vacant now" row: a card with the freshness on the left and the stepper on the right. */
export function VacantNow({ value, onChange, disabled, children }: VacantNowProps) {
  const { t } = useLanguage();
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-card p-4 shadow-panel">
      <div className="flex min-w-0 flex-1 basis-56 flex-col gap-1.5">
        <span className="text-sm font-semibold">{t('lister.editor.space.vacantNow')}</span>
        {children}
      </div>
      <VacantStepper value={value} onChange={onChange} disabled={disabled} />
    </div>
  );
}

/**
 * An existing space type's count is saved the moment it changes, through the availability endpoints (a PATCH does not carry it).
 * The detail query is refreshed here because those hooks only refresh the dashboard.
 */
export function ExistingVacancy({ spaceType, buildingId }: { spaceType: SpaceType; buildingId: string }) {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const setCount = useSetVacantCount();
  const confirm = useConfirmVacantCount();
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.lister.building(buildingId) });

  // While a change is in flight the stepper shows the number just asked for, not the old one.
  const shown = setCount.isPending ? setCount.variables.vacantCount : spaceType.vacantCount;
  const days = daysSince(spaceType.lastConfirmedAt);

  return (
    <VacantNow value={shown} disabled={setCount.isPending} onChange={(vacantCount) => setCount.mutate({ spaceTypeId: spaceType.id, vacantCount }, { onSuccess: refresh })}>
      <ConfirmedLine daysSinceConfirmed={days} freshness={freshnessOf(spaceType)} />
      {spaceType.vacantCount > 0 && days > 0 && (
        <button
          type="button"
          disabled={confirm.isPending}
          onClick={() => confirm.mutate({ spaceTypeId: spaceType.id }, { onSuccess: refresh })}
          className="w-fit text-xs font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 dark:text-primary-bright"
        >
          {t('lister.editor.space.confirmNow', { count: spaceType.vacantCount })}
        </button>
      )}
    </VacantNow>
  );
}
