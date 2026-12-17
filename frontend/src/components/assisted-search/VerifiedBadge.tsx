import sealUrl from '@/assets/icons/seal.svg';
import { Pill } from '@/components/lister/Pill';
import { useLanguage } from '@/hooks/use-language';

/** A listed unit of a verified building is "Azkeja-verified"; anything else says so plainly. */
export function VerifiedBadge({ verified }: { verified: boolean }) {
  const { t } = useLanguage();
  return verified ? <Pill tone="teal" icon={sealUrl}>{t('assistedSearch.candidate.verified')}</Pill> : <Pill tone="amber">{t('assistedSearch.candidate.notVerified')}</Pill>;
}
