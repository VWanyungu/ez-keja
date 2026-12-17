import { closeDb } from '../v1/db/knex.js';
import { runViewingMaintenance } from '../v1/modules/viewing-queue/maintenance.js';

// Every 15 minutes from cron (deploy/crontab.example): booking reminders and the no-show sweep. Idempotent.
try {
  console.log(JSON.stringify({ job: 'viewing-maintenance', ...(await runViewingMaintenance()) }));
} catch (err) {
  console.error('viewing-maintenance failed', err);
  process.exitCode = 1;
} finally {
  await closeDb();
}
