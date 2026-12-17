import { closeDb } from '../v1/db/knex.js';
import { dispatchVacancyAlerts } from '../v1/modules/alerts/dispatch.js';

// Every 5 minutes from cron (deploy/crontab.example). Signals are claimed with SKIP LOCKED and marked processed in
// the same transaction, so overlapping runs or two instances never send the same alert twice.
try {
  console.log(JSON.stringify({ job: 'dispatch-vacancy-alerts', ...(await dispatchVacancyAlerts()) }));
} catch (err) {
  console.error('dispatch-vacancy-alerts failed', err);
  process.exitCode = 1;
} finally {
  await closeDb();
}
