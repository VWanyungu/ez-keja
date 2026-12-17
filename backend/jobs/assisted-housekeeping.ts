import { closeDb } from '../v1/db/knex.js';
import { runHousekeeping } from '../v1/modules/assisted-search/housekeeping.js';
import { ensureRegistered, installPaymentsPort } from '../v1/modules/payments/service.js';

// Hourly (deploy/crontab.example): releases unpaid searches after 2 hours and alerts Admins about unassigned (24 h) and overdue searches.
try {
  // The cron process has no API router, so it installs the real payments port itself (else stale payments are skipped).
  ensureRegistered();
  installPaymentsPort();
  console.log(JSON.stringify({ job: 'assisted-housekeeping', ...(await runHousekeeping()) }));
} catch (err) {
  console.error('assisted-housekeeping failed', err);
  process.exitCode = 1;
} finally {
  await closeDb();
}
