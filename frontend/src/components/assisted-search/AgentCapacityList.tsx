import { useState } from 'react';
import { INPUT, NativeSelect } from '@/components/assisted-search/fields';
import { Field } from '@/components/lister/editor/fields';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { useAgentAccounts, useAssistedAgents, useSaveAgent } from '@/hooks/queries/use-assisted-search';
import { useLanguage } from '@/hooks/use-language';
import type { AssistedAgent } from '@/types/assisted-search';
import { Gate } from './PageFrame';

function AgentRow({ agent }: { agent: AssistedAgent }) {
  const { t } = useLanguage();
  const save = useSaveAgent();
  const [isActive, setActive] = useState(agent.isActive);
  const [maxOpen, setMaxOpen] = useState(String(agent.maxOpen));
  const [minutes, setMinutes] = useState(String(agent.weeklyMinutesCap));
  const valid = Number(maxOpen) >= 1 && Number(maxOpen) <= 50 && Number(minutes) >= 60 && Number(minutes) <= 6000;
  const dirty = isActive !== agent.isActive || Number(maxOpen) !== agent.maxOpen || Number(minutes) !== agent.weeklyMinutesCap;

  return (
    <li className="flex flex-col gap-4 rounded-2xl bg-muted p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="text-lg font-medium tracking-tight">{agent.displayName}</h3>
        <span className="text-sm text-muted-foreground">{t('assistedSearch.settings.load', { open: agent.open, minutes: agent.minutesThisWeek })}</span>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate({ userId: agent.userId, isActive, maxOpen: Number(maxOpen), weeklyMinutesCap: Number(minutes) });
        }}
        className="flex flex-col gap-4"
      >
        <div className="flex items-center gap-3">
          <Checkbox id={`active-${agent.userId}`} checked={isActive} onCheckedChange={(v) => setActive(v === true)} />
          <label htmlFor={`active-${agent.userId}`} className="text-[15px]">
            {t('assistedSearch.settings.active')}
          </label>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('assistedSearch.settings.maxOpen')}>{(id) => <input id={id} type="number" min={1} max={50} value={maxOpen} onChange={(e) => setMaxOpen(e.target.value)} className={`${INPUT} w-full bg-card`} />}</Field>
          <Field label={t('assistedSearch.settings.weeklyMinutes')}>{(id) => <input id={id} type="number" min={60} max={6000} value={minutes} onChange={(e) => setMinutes(e.target.value)} className={`${INPUT} w-full bg-card`} />}</Field>
        </div>
        <Button type="submit" variant="solid" className="w-fit" disabled={!valid || !dirty || save.isPending}>
          {t('assistedSearch.settings.save')}
        </Button>
      </form>
    </li>
  );
}

/** Switch another agent on: the people list filtered to agents not yet set up. Caretakers are refused by the API. */
function AddAgent({ taken }: { taken: Set<string> }) {
  const { t } = useLanguage();
  const accounts = useAgentAccounts();
  const save = useSaveAgent();
  const [userId, setUserId] = useState('');
  const options = (accounts.data ?? []).filter((a) => !taken.has(a.id));
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate({ userId, isActive: true }, { onSuccess: () => setUserId('') });
      }}
      className="flex flex-wrap items-end gap-3"
    >
      <Field label={t('assistedSearch.settings.addAgent')} className="min-w-60 flex-1">
        {(id) => (
          <NativeSelect id={id} value={userId} onChange={(e) => setUserId(e.target.value)}>
            <option value="">{t('assistedSearch.form.choose')}</option>
            {options.map((a) => (
              <option key={a.id} value={a.id}>
                {a.displayName} ({a.email})
              </option>
            ))}
          </NativeSelect>
        )}
      </Field>
      <Button type="submit" variant="solid" disabled={!userId || save.isPending}>
        {t('assistedSearch.settings.enable')}
      </Button>
    </form>
  );
}

export function AgentCapacityList() {
  const agents = useAssistedAgents();
  return (
    <Gate query={agents} data={agents.data}>
      {(list) => (
        <div className="flex flex-col gap-5">
          {list.length > 0 && (
            <ul className="flex flex-col gap-3">
              {list.map((a) => (
                <AgentRow key={`${a.userId}-${a.isActive}-${a.maxOpen}-${a.weeklyMinutesCap}`} agent={a} />
              ))}
            </ul>
          )}
          <AddAgent taken={new Set(list.map((a) => a.userId))} />
        </div>
      )}
    </Gate>
  );
}
