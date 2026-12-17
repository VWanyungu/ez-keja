import { Link } from 'react-router-dom';
import { VerifiedBadge } from '@/components/assisted-search/VerifiedBadge';
import { EmptyState } from '@/components/shared/EmptyState';
import { useLanguage } from '@/hooks/use-language';
import { formatKes } from '@/lib/kes';
import type { Candidate } from '@/types/assisted-search';

/** The units the agent has shared. The landlord's details are never in the hunter's answer. */
export function HunterCandidates({ candidates }: { candidates: Candidate[] }) {
  const { t } = useLanguage();
  if (candidates.length === 0) return <EmptyState className="py-6" title={t('assistedSearch.candidate.emptyTitle')} description={t('assistedSearch.candidate.emptyBody')} />;
  return (
    <ul className="flex flex-col gap-3">
      {candidates.map((c) => (
        <li key={c.id} className="flex flex-col gap-2 rounded-2xl bg-muted p-5">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
            <h3 className="text-lg font-medium leading-6 tracking-tight">{c.title}</h3>
            <VerifiedBadge verified={c.azkejaVerified} />
          </div>
          {c.addressText && <p className="text-sm text-muted-foreground">{c.addressText}</p>}
          {c.rentKes !== null && <p className="text-[15px] font-medium">{t('assistedSearch.candidate.rent', { amount: formatKes(c.rentKes) })}</p>}
          {c.description && <p className="whitespace-pre-line text-sm leading-6">{c.description}</p>}
          {c.kind === 'listed' && c.buildingId && (
            <Link to={`/buildings/${c.buildingId}`} className="w-fit text-sm font-medium text-accent-foreground hover:underline">
              {t('assistedSearch.candidate.viewListing')}
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}
