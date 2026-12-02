import { useLanguage } from '@/hooks/use-language';
import type { MyBuilding, VerificationCase } from '@/types/lister';

/** What the page shows for one subject: a case status, or nothing filed yet. */
export type SubjectState = 'none' | 'pending' | 'approved' | 'rejected' | 'revoked';

export type Target = { type: 'account' } | { type: 'building'; buildingId: string };

export const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'application/pdf'];

const isLive = (c: VerificationCase) => c.status !== 'superseded';

/** The latest case wins; a superseded one has been replaced by a newer filing. */
function latest(cases: VerificationCase[]): VerificationCase | undefined {
  return cases.filter(isLive).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))[0];
}

export const accountCase = (cases: VerificationCase[]) => latest(cases.filter((c) => c.subjectType === 'account'));

export const buildingCase = (cases: VerificationCase[], buildingId: string) =>
  latest(cases.filter((c) => c.subjectType === 'building' && c.building?.id === buildingId));

export const stateOf = (c: VerificationCase | undefined): SubjectState => (c ? (c.status as SubjectState) : 'none');

/** A building with no case still counts as verified when the building says so (e.g. verified before this list existed). */
export const buildingState = (c: VerificationCase | undefined, b: MyBuilding): SubjectState =>
  c ? stateOf(c) : b.verificationStatus === 'verified' ? 'approved' : 'none';

/** Rejected, revoked or never filed: the lister has something to send. */
export const needsEvidence = (state: SubjectState) => state === 'none' || state === 'rejected' || state === 'revoked';

/** "22 Nov" in the page language. */
export function useFormatDay() {
  const { language } = useLanguage();
  const fmt = new Intl.DateTimeFormat(language === 'sw' ? 'sw' : 'en-GB', { day: 'numeric', month: 'short' });
  return (iso: string) => fmt.format(new Date(iso));
}
