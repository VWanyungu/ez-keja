import { useState } from 'react';
import { ApiError } from '@/api/client';
import { INPUT, NativeSelect, Notice } from '@/components/assisted-search/fields';
import { ReasonForm } from '@/components/assisted-search/ReasonForm';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, TextArea } from '@/components/lister/editor/fields';
import { Button } from '@/components/ui/button';
import { useAdminCancel, useAssign, useAssistedAgents, useRefund, useRejectOutcome } from '@/hooks/queries/use-assisted-search';
import { useLanguage } from '@/hooks/use-language';
import { useErrorMessage } from '@/hooks/use-report-error';
import type { AdminSearchDetail } from '@/types/assisted-search';

type Panel = 'assign' | 'refund' | 'reject' | 'cancel' | null;

/** Pick an agent (with their load shown). A full agent needs an override reason, which the API records in the audit log. */
function AssignPanel({ search, onDone }: { search: AdminSearchDetail; onDone: () => void }) {
  const { t } = useLanguage();
  const message = useErrorMessage();
  const agents = useAssistedAgents();
  const assign = useAssign(search.id);
  const [agentId, setAgentId] = useState('');
  const [reason, setReason] = useState('');
  const full = assign.error instanceof ApiError && assign.error.code === 'AGENT_AT_CAPACITY';
  const enabled = (agents.data ?? []).filter((a) => a.isActive);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        assign.mutate({ agentId, ...(full && reason.trim() && { overrideReason: reason.trim() }) }, { onSuccess: onDone });
      }}
      className="flex flex-col gap-4"
    >
      <Field label={t('assistedSearch.admin.agent')} hint={enabled.length === 0 && !agents.isPending ? t('assistedSearch.admin.noAgents') : undefined}>
        {(id) => (
          <NativeSelect id={id} value={agentId} onChange={(e) => setAgentId(e.target.value)}>
            <option value="">{t('assistedSearch.form.choose')}</option>
            {enabled.map((a) => (
              <option key={a.userId} value={a.userId}>
                {t('assistedSearch.admin.agentOption', { name: a.displayName, open: a.open, max: a.maxOpen })}
              </option>
            ))}
          </NativeSelect>
        )}
      </Field>
      {full && (
        <>
          <Notice tone="warning">{message(assign.error)}</Notice>
          <Field label={t('assistedSearch.admin.override')} hint={t('assistedSearch.admin.overrideHint')}>
            {(id) => <TextArea id={id} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} className="min-h-[72px]" />}
          </Field>
        </>
      )}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" variant="solid" disabled={!agentId || assign.isPending || (full && reason.trim().length < 3)}>
          {full ? t('assistedSearch.admin.assignOverride') : t('assistedSearch.admin.assign')}
        </Button>
        <Button type="button" variant="soft" onClick={onDone}>
          {t('assistedSearch.action.back')}
        </Button>
      </div>
    </form>
  );
}

/** Refund the hunter: the agreed refund by default. The amount can differ for a goodwill case; the API refuses more than was paid. */
function RefundPanel({ search, onDone }: { search: AdminSearchDetail; onDone: () => void }) {
  const { t } = useLanguage();
  const refund = useRefund(search.id);
  const [amount, setAmount] = useState(String(search.agreement?.refundKes ?? ''));
  const [reason, setReason] = useState('');
  const valid = Number(amount) >= 1 && Number.isInteger(Number(amount)) && reason.trim().length >= 3;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) refund.mutate({ amountKes: Number(amount), reason: reason.trim() }, { onSuccess: onDone });
      }}
      className="flex flex-col gap-4"
    >
      <Field label={t('assistedSearch.admin.refundAmount')} hint={t('assistedSearch.admin.refundHint')}>
        {(id) => <input id={id} type="number" inputMode="numeric" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} className={`${INPUT} w-full sm:w-60`} />}
      </Field>
      <Field label={t('assistedSearch.admin.reason')}>{(id) => <TextArea id={id} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} className="min-h-[72px]" />}</Field>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" variant="solid" disabled={!valid || refund.isPending}>
          {t('assistedSearch.admin.refundConfirm')}
        </Button>
        <Button type="button" variant="soft" onClick={onDone}>
          {t('assistedSearch.action.back')}
        </Button>
      </div>
    </form>
  );
}

/** Cancel a search: a reason, how much to refund (blank = the API's default for the state) and whether the agent still earns for the work done. */
function CancelPanel({ search, onDone }: { search: AdminSearchDetail; onDone: () => void }) {
  const { t } = useLanguage();
  const cancel = useAdminCancel(search.id);
  const [reason, setReason] = useState('');
  const [amount, setAmount] = useState('');
  const [payAgent, setPayAgent] = useState(false);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        cancel.mutate({ reason: reason.trim(), ...(amount !== '' && { refundKes: Number(amount) }), payAgent }, { onSuccess: onDone });
      }}
      className="flex flex-col gap-4"
    >
      <Field label={t('assistedSearch.admin.reason')}>{(id) => <TextArea id={id} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} className="min-h-[72px]" />}</Field>
      <Field label={t('assistedSearch.admin.cancelRefund')} hint={t('assistedSearch.admin.cancelRefundHint')}>
        {(id) => <input id={id} type="number" inputMode="numeric" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} className={`${INPUT} w-full sm:w-60`} />}
      </Field>
      <div className="flex items-start gap-3">
        <Checkbox id="pay-agent" checked={payAgent} onCheckedChange={(v) => setPayAgent(v === true)} className="mt-0.5" />
        <label htmlFor="pay-agent" className="text-[15px] leading-6">
          {t('assistedSearch.admin.payAgent')}
        </label>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" variant="solid" disabled={reason.trim().length < 3 || cancel.isPending}>
          {t('assistedSearch.admin.cancelConfirm')}
        </Button>
        <Button type="button" variant="soft" onClick={onDone}>
          {t('assistedSearch.action.back')}
        </Button>
      </div>
    </form>
  );
}

const ASSIGNABLE = ['paid', 'assigned', 'searching', 'viewings_arranged'];
const CANCELLABLE = ['draft', 'awaiting_payment', 'paid', 'assigned', 'searching', 'viewings_arranged'];

/** What Admin can do to a search in its current state; one panel open at a time. */
export function AdminActions({ search }: { search: AdminSearchDetail }) {
  const { t } = useLanguage();
  const reject = useRejectOutcome(search.id);
  const [panel, setPanel] = useState<Panel>(null);
  const close = () => setPanel(null);

  const canRefund = search.status === 'refund_pending' || (search.status === 'completed' && Boolean(search.disputedAt));
  const buttons: Array<[Exclude<Panel, null>, boolean, string]> = [
    ['assign', ASSIGNABLE.includes(search.status), search.agent ? t('assistedSearch.admin.reassign') : t('assistedSearch.admin.assign')],
    ['refund', canRefund, t('assistedSearch.admin.refund')],
    ['reject', search.status === 'refund_pending', t('assistedSearch.admin.rejectOutcome')],
    ['cancel', CANCELLABLE.includes(search.status), t('assistedSearch.admin.cancel')],
  ];
  const shown = buttons.filter(([, allowed]) => allowed);
  if (shown.length === 0) return null;

  if (panel === 'assign') return <AssignPanel search={search} onDone={close} />;
  if (panel === 'refund') return <RefundPanel search={search} onDone={close} />;
  if (panel === 'cancel') return <CancelPanel search={search} onDone={close} />;
  if (panel === 'reject') {
    return <ReasonForm label="assistedSearch.admin.rejectReason" submitLabel="assistedSearch.admin.rejectOutcome" optional pending={reject.isPending} onCancel={close} onSubmit={(reason) => reject.mutate(reason || undefined, { onSuccess: close })} />;
  }
  return (
    <div className="flex flex-wrap gap-3">
      {shown.map(([name, , label]) => (
        <Button key={name} type="button" variant={name === 'cancel' ? 'soft' : 'solid'} onClick={() => setPanel(name)}>
          {label}
        </Button>
      ))}
    </div>
  );
}
