import { NativeSelect } from '@/components/assisted-search/fields';
import { useAgentAccounts } from '@/hooks/queries/use-assisted-search';
import { useSetVisitAgent } from '@/hooks/queries/use-visits';
import { useFormat } from '@/hooks/use-format';
import { useLanguage } from '@/hooks/use-language';
import type { CoverageRow } from '@/types/visits';

/** Every published building, how long since its last visit, and who is assigned. Choosing an agent assigns at once. */
export function CoverageTable({ rows }: { rows: CoverageRow[] }) {
  const { t } = useLanguage();
  const format = useFormat();
  const accounts = useAgentAccounts();
  const setAgent = useSetVisitAgent();
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((b) => (
        <li key={b.buildingId} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-2xl bg-muted px-5 py-4">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="font-medium">{b.name}</span>
            <span className="text-sm text-muted-foreground">{b.lastVisitAt ? t('visits.coverage.last', { date: format.date(b.lastVisitAt), days: b.daysSinceLastVisit ?? 0 }) : t('visits.due.never')}</span>
          </div>
          <label className="flex w-full flex-col gap-1 text-sm font-medium sm:w-64">
            {t('visits.coverage.agent')}
            <NativeSelect
              value={b.assignedAgent?.id ?? ''}
              disabled={setAgent.isPending}
              className="bg-card"
              onChange={(e) => setAgent.mutate({ buildingId: b.buildingId, agentId: e.target.value || null })}
            >
              <option value="">{t('visits.coverage.none')}</option>
              {b.assignedAgent && !(accounts.data ?? []).some((a) => a.id === b.assignedAgent!.id) && <option value={b.assignedAgent.id}>{b.assignedAgent.displayName}</option>}
              {(accounts.data ?? []).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.displayName}
                </option>
              ))}
            </NativeSelect>
          </label>
        </li>
      ))}
    </ul>
  );
}
