import { closeDb } from '../v1/db/knex.js';
import { sendVisitReminders } from '../v1/modules/visits/reminders.js';

// Daily 08:15 (deploy/crontab.example): one combined N-41 per agent whose assigned buildings are due a visit. Idempotent per Nairobi day.
try {
  console.log(JSON.stringify({ job: 'visit-reminders', ...(await sendVisitReminders()) }));
} catch (err) {
  console.error('visit-reminders failed', err);
  process.exitCode = 1;
} finally {
  await closeDb();
}
