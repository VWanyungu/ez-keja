import type { Freshness, MyBuilding } from '@/types/lister';

const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

/** "KES 9,500". */
export const formatMoney = (amount: number, currencyCode: string) => `${currencyCode} ${number.format(amount)}`;

/** The only kinds of account that may list buildings (ASM-10). */
export const LISTER_ROLES = ['landlord', 'agent', 'admin'] as const;

/** A Fully let space type has no freshness to speak of, so it never counts as needing a confirmation. */
export const needsConfirming = (spaceType: { vacantCount: number; freshness: Freshness }) =>
  spaceType.vacantCount > 0 && spaceType.freshness === 'may_be_outdated';

/** The numbers in the dashboard's summary cards. */
export function summariseBuildings(buildings: MyBuilding[]) {
  const spaceTypes = buildings.flatMap((b) => b.spaceTypes);
  const vacant = spaceTypes.filter((s) => s.vacantCount > 0);
  const fresh = vacant.filter((s) => s.freshness === 'fresh').length;
  return {
    buildings: buildings.length,
    verified: buildings.filter((b) => b.verificationStatus === 'verified').length,
    pending: buildings.filter((b) => b.verificationStatus !== 'verified').length,
    vacantUnits: spaceTypes.reduce((sum, s) => sum + s.vacantCount, 0),
    vacantTypes: vacant.length,
    needConfirming: vacant.length - fresh,
    /** Whole percent of Vacant space types confirmed within the freshness window; 100 when there are none. */
    compliance: vacant.length === 0 ? 100 : Math.round((fresh / vacant.length) * 100),
  };
}
