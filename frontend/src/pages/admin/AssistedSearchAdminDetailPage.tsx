import { Link, useParams } from 'react-router-dom';
import { AdminActions } from '@/components/assisted-search/AdminActions';
import { Facts, RequirementsFacts } from '@/components/assisted-search/AgreementSummary';
import { FileLinkButton } from '@/components/assisted-search/FileLinkButton';
import { Notice } from '@/components/assisted-search/fields';
import { OutcomeBanner } from '@/components/assisted-search/OutcomeBanner';
import { Gate, PageFrame, Section } from '@/components/assisted-search/PageFrame';
import { StatusText } from '@/components/assisted-search/StatusText';
import { HunterCandidates } from '@/components/assisted-search/HunterCandidates';
import { ViewingsList } from '@/components/assisted-search/ViewingsList';
import { VerifiedBadge } from '@/components/assisted-search/VerifiedBadge';
import { Button } from '@/components/ui/button';
import { useAdminSearch } from '@/hooks/queries/use-assisted-search';
import { useFormat } from '@/hooks/use-format';
import { useLanguage } from '@/hooks/use-language';
import type { MessageKey } from '@/i18n/messages';
import { formatKes, formatMinutes } from '@/lib/kes';
import type { AdminSearchDetail } from '@/types/assisted-search';

function Detail({ search }: { search: AdminSearchDetail }) {
  const { t } = useLanguage();
  const format = useFormat();

  return (
    <>
      <Section>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <StatusText status={search.status} />
          {search.dueAt && <span className="text-sm text-muted-foreground">{t('assistedSearch.agent.due', { date: format.date(search.dueAt) })}</span>}
        </div>
        <Facts
          items={[
            [t('assistedSearch.admin.hunter'), search.client?.displayName ?? '-'],
            [t('assistedSearch.admin.contact'), `${search.hunterContact.email}${search.hunterContact.phone ? ` · ${search.hunterContact.phone}` : ''}`],
            [t('assistedSearch.admin.agent'), search.agent?.displayName ?? t('assistedSearch.admin.unassigned')],
            [t('assistedSearch.admin.minutes'), formatMinutes(search.minutesTotal)],
          ]}
        />
        <OutcomeBanner search={search} />
        {search.cancelReason && <Notice>{t('assistedSearch.admin.cancelReason', { reason: search.cancelReason })}</Notice>}
        {search.disputedAt && (
          <Notice tone="warning">
            <p className="font-medium">{t('assistedSearch.admin.disputed', { date: format.date(search.disputedAt) })}</p>
            {search.disputeReason && <p>{search.disputeReason}</p>}
          </Notice>
        )}
        <AdminActions search={search} />
      </Section>

      <Section title={t('assistedSearch.detail.requirements')}>
        <RequirementsFacts requirements={search.requirements} agreement={search.agreement} />
      </Section>

      {search.refund && (
        <Section title={t('assistedSearch.admin.refund')}>
          <Facts items={[[t('assistedSearch.admin.refundAmount'), formatKes(search.refund.amountKes)], [t('assistedSearch.admin.refundedOn'), format.date(search.refund.refundedAt)]]} />
        </Section>
      )}

      {search.charges.length > 0 && (
        <Section title={t('assistedSearch.admin.charges')}>
          <ul className="flex flex-col gap-2 text-sm">
            {search.charges.map((c) => (
              <li key={c.chargeId} className="flex flex-wrap justify-between gap-x-4 rounded-xl bg-muted px-4 py-2.5">
                <span>{format.dateTime(c.createdAt)}</span>
                <span className={c.appliedAt ? 'text-accent-foreground' : 'text-warning'}>{c.appliedAt ? t('assistedSearch.admin.chargeApplied') : t('assistedSearch.admin.chargeNotApplied')}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title={t('assistedSearch.candidate.heading')}>
        <AdminCandidates search={search} />
      </Section>

      {search.viewings.length > 0 && (
        <Section title={t('assistedSearch.viewing.title')}>
          <ViewingsList viewings={search.viewings} candidates={search.candidates} />
        </Section>
      )}

      {search.timeEntries.length > 0 && (
        <Section title={t('assistedSearch.time.title')}>
          <ul className="flex flex-col gap-2 text-sm">
            {search.timeEntries.map((e) => (
              <li key={e.id} className="flex flex-wrap justify-between gap-x-4 rounded-xl bg-muted px-4 py-2.5">
                <span>
                  {format.date(e.workedOn)} · {formatMinutes(e.minutes)}
                </span>
                {e.note && <span className="text-muted-foreground">{e.note}</span>}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}

/** The full candidate record for Admin: what the hunter sees plus landlord details and the permission proof. */
function AdminCandidates({ search }: { search: AdminSearchDetail }) {
  const { t } = useLanguage();
  if (search.candidates.length === 0) return <HunterCandidates candidates={[]} />;
  return (
    <ul className="flex flex-col gap-3">
      {search.candidates.map((c) => (
        <li key={c.id} className="flex flex-col gap-2 rounded-2xl bg-muted p-5">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
            <h3 className="text-lg font-medium leading-6 tracking-tight">{c.title}</h3>
            <VerifiedBadge verified={c.azkejaVerified} />
          </div>
          <p className="text-sm text-muted-foreground">
            {[c.addressText, c.rentKes !== null ? formatKes(c.rentKes) : null, c.landlordName, c.landlordPhone].filter(Boolean).join(' · ')}
          </p>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span>{c.sharedAt ? t('assistedSearch.candidate.shared') : t('assistedSearch.candidate.notShared')}</span>
            {c.kind === 'unlisted' && <span className="text-muted-foreground">{t('assistedSearch.permission.label')}: {t(`assistedSearch.permission.${c.landlordPermission ?? 'not_asked'}` as MessageKey)}</span>}
            {c.permissionFileId && <FileLinkButton fileId={c.permissionFileId} label={t('assistedSearch.admin.permissionProof')} />}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** `/admin/assisted-searches/:searchId`: the full record, with the assign, refund and cancel decisions. */
export default function AssistedSearchAdminDetailPage() {
  const { t } = useLanguage();
  const { searchId } = useParams();
  const search = useAdminSearch(searchId);
  return (
    <PageFrame
      title={t('assistedSearch.admin.detailTitle')}
      narrow
      actions={
        <Button asChild variant="soft">
          <Link to="/admin/assisted-searches">{t('assistedSearch.admin.backToQueue')}</Link>
        </Button>
      }
    >
      <Gate query={search} data={search.data}>
        {(data) => <Detail search={data} />}
      </Gate>
    </PageFrame>
  );
}
