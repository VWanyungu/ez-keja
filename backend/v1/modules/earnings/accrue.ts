import db from '../../db/knex.js';
import { withTx } from '../../db/tx.js';
import { recordEarning } from '../../lib/earnings.js';

/**
 * Pays the agent who submitted a building case that Admin approved (KES 100, `earn_building_kes`). Scanning approved cases
 * instead of hooking the approval keeps modules/verification untouched, and (kind, source) uniqueness makes a rerun, or two
 * instances at once, harmless. A later revoke does not claw back: the Admin summary flags it for a manual reversal.
 */
export async function accrueBuildingEarnings(batch = 200): Promise<{ scanned: number; paid: number }> {
  const cases = (await db('verification_cases as c')
    .join('profiles as p', 'p.user_id', 'c.submitted_by')
    .join('user_roles as r', function () {
      this.on('r.user_id', 'p.user_id').andOnVal('r.role', 'agent');
    })
    .where({ 'c.subject_type': 'building', 'c.status': 'approved', 'c.origin': 'applicant', 'p.agent_type': 'agent' })
    .whereNull('p.erased_at')
    .whereNotExists(db('earning_entries as e').whereRaw("e.kind = 'building_approved' AND e.source_id = c.id AND e.reversal_of IS NULL").select(db.raw('1')))
    .orderBy('c.decided_at').limit(batch)
    .select('c.id', 'c.submitted_by', 'c.subject_building_id')) as Array<{ id: string; submitted_by: string; subject_building_id: string }>;

  let paid = 0;
  for (const c of cases) {
    const result = await withTx((trx) =>
      recordEarning(trx, { userId: c.submitted_by, kind: 'building_approved', sourceType: 'verification_case', sourceId: c.id, buildingId: c.subject_building_id }),
    );
    if (result.inserted) paid += 1;
  }
  return { scanned: cases.length, paid };
}
