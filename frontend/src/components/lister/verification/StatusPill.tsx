import clockUrl from '@/assets/icons/clock.svg';
import sealUrl from '@/assets/icons/seal.svg';
import { Pill } from '@/components/lister/Pill';
import type { SubjectState } from '@/components/lister/verification/cases';
import { useLanguage } from '@/hooks/use-language';
import type { MessageKey } from '@/i18n/messages';

const LABELS: Record<SubjectState, { key: MessageKey; building: MessageKey }> = {
  none: { key: 'lister.verification.status.notSubmitted', building: 'lister.verification.status.notSubmitted' },
  pending: { key: 'lister.verification.status.inReview', building: 'lister.verification.pending' },
  approved: { key: 'lister.verification.status.verified', building: 'lister.verification.status.verified' },
  rejected: { key: 'lister.verification.status.rejected', building: 'lister.verification.status.rejected' },
  revoked: { key: 'lister.verification.status.revoked', building: 'lister.verification.status.revoked' },
};

interface StatusPillProps {
  state: SubjectState;
  /** A building reads "Pending" where the lister's own card reads "In review". */
  building?: boolean;
}

/** The status chip of a verification case: Verified, In review / Pending, Rejected, Revoked or Not submitted. */
export function StatusPill({ state, building = false }: StatusPillProps) {
  const { t } = useLanguage();
  const label = t(building ? LABELS[state].building : LABELS[state].key);
  if (state === 'approved') return <Pill tone="teal" icon={sealUrl}>{label}</Pill>;
  if (state === 'pending') return <Pill tone="amber" icon={clockUrl}>{label}</Pill>;
  if (state === 'rejected' || state === 'revoked') return <Pill tone="red">{label}</Pill>;
  return <Pill>{label}</Pill>;
}
