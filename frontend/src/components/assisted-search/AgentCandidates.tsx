import { useState } from 'react';
import { INPUT } from '@/components/assisted-search/fields';
import { VerifiedBadge } from '@/components/assisted-search/VerifiedBadge';
import { Pill } from '@/components/lister/Pill';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/shared/EmptyState';
import { useMarkChecked, usePromoteCandidate, useSetPermission, useShareCandidate, useUploadPermissionFile } from '@/hooks/queries/use-assisted-search';
import { useFormat } from '@/hooks/use-format';
import { useLanguage } from '@/hooks/use-language';
import type { MessageKey } from '@/i18n/messages';
import { formatKes } from '@/lib/kes';
import type { Candidate } from '@/types/assisted-search';

/** An unlisted unit can be listed on Azkeja once the landlord has agreed in writing (proof uploaded). */
function PermissionBlock({ searchId, candidate }: { searchId: string; candidate: Candidate }) {
  const { t } = useLanguage();
  const upload = useUploadPermissionFile();
  const setPermission = useSetPermission(searchId);
  const promote = usePromoteCandidate(searchId);
  const [buildingId, setBuildingId] = useState('');
  const permission = candidate.landlordPermission ?? 'not_asked';
  const busy = upload.isPending || setPermission.isPending;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm font-medium">
        {t('assistedSearch.permission.label')}: <span className="font-normal text-muted-foreground">{t(`assistedSearch.permission.${permission}` as MessageKey)}</span>
      </p>
      {candidate.promotedBuildingId ? (
        <p className="text-sm text-accent-foreground">{t('assistedSearch.permission.promoted')}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <label className="cursor-pointer rounded-full bg-card px-4 py-1.5 text-sm font-medium transition-colors duration-500 ease-fluid focus-within:ring-2 focus-within:ring-ring hover:bg-tint">
              {t('assistedSearch.permission.upload')}
              <input
                type="file"
                accept="image/jpeg,image/png,application/pdf"
                className="sr-only"
                disabled={busy}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) upload.mutate(file, { onSuccess: (saved) => setPermission.mutate({ candidateId: candidate.id, status: 'granted', fileId: saved.id }) });
                  e.target.value = '';
                }}
              />
            </label>
            <Button type="button" variant="soft" disabled={busy} onClick={() => setPermission.mutate({ candidateId: candidate.id, status: 'refused' })}>
              {t('assistedSearch.permission.refused')}
            </Button>
          </div>
          {permission === 'granted' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                promote.mutate({ candidateId: candidate.id, buildingId: buildingId.trim() });
              }}
              className="flex flex-wrap items-end gap-3"
            >
              <label className="flex min-w-0 flex-1 flex-col gap-1.5 text-sm font-medium">
                {t('assistedSearch.permission.buildingId')}
                <input value={buildingId} onChange={(e) => setBuildingId(e.target.value)} className={`${INPUT} w-full font-normal`} />
              </label>
              <Button type="submit" variant="solid" disabled={!buildingId.trim() || promote.isPending}>
                {t('assistedSearch.permission.promote')}
              </Button>
            </form>
          )}
        </>
      )}
    </div>
  );
}

function CandidateRow({ searchId, candidate, editable }: { searchId: string; candidate: Candidate; editable: boolean }) {
  const { t } = useLanguage();
  const format = useFormat();
  const checked = useMarkChecked(searchId);
  const share = useShareCandidate(searchId);
  const seen = Boolean(candidate.agentCheckedAt);

  return (
    <li className="flex flex-col gap-3 rounded-2xl bg-muted p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <h3 className="text-lg font-medium leading-6 tracking-tight">{candidate.title}</h3>
        <VerifiedBadge verified={candidate.azkejaVerified} />
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
        {candidate.addressText && <span>{candidate.addressText}</span>}
        {candidate.rentKes !== null && <span>{formatKes(candidate.rentKes)}</span>}
        {candidate.landlordName && <span>{candidate.landlordName}</span>}
        {candidate.landlordPhone && (
          <a href={`tel:${candidate.landlordPhone}`} className="font-medium text-accent-foreground hover:underline">
            {candidate.landlordPhone}
          </a>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {seen ? <Pill tone="teal">{t('assistedSearch.candidate.seenOn', { date: format.date(candidate.agentCheckedAt) })}</Pill> : <Pill tone="amber">{t('assistedSearch.candidate.notSeen')}</Pill>}
        {candidate.sharedAt && <Pill tone="teal">{t('assistedSearch.candidate.shared')}</Pill>}
        {editable && !seen && (
          <Button type="button" variant="solid" disabled={checked.isPending} onClick={() => checked.mutate(candidate.id)}>
            {t('assistedSearch.candidate.markSeen')}
          </Button>
        )}
        {editable && seen && !candidate.sharedAt && (
          <Button type="button" variant="solid" disabled={share.isPending} onClick={() => share.mutate(candidate.id)}>
            {t('assistedSearch.candidate.share')}
          </Button>
        )}
      </div>
      {!seen && <p className="text-xs text-muted-foreground">{t('assistedSearch.candidate.seenFirst')}</p>}
      {editable && candidate.kind === 'unlisted' && <PermissionBlock searchId={searchId} candidate={candidate} />}
    </li>
  );
}

export function AgentCandidates({ searchId, candidates, editable }: { searchId: string; candidates: Candidate[]; editable: boolean }) {
  const { t } = useLanguage();
  if (candidates.length === 0) return <EmptyState className="py-6" title={t('assistedSearch.candidate.agentEmpty')} />;
  return (
    <ul className="flex flex-col gap-3">
      {candidates.map((c) => (
        <CandidateRow key={c.id} searchId={searchId} candidate={c} editable={editable} />
      ))}
    </ul>
  );
}
