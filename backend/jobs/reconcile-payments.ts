import { closeDb } from '../v1/db/knex.js';
import { runInvariantChecks } from '../v1/modules/payments/reconcile.js';

// Daily 04:00. Internal consistency checks over the ledger; writes one payment_reconciliation_runs row and tells
// the Admins (N-24) at most once per day. The statement reconciliation is an Admin action, not part of this job.
try {
  const { report, anomalies } = await runInvariantChecks();
  console.log(JSON.stringify({ job: 'reconcile-payments', anomalies, unknownChargeEvents: report.unknownChargeEvents }));
} catch (err) {
  console.error('reconcile-payments failed', err);
  process.exitCode = 1;
} finally {
  await closeDb();
}
