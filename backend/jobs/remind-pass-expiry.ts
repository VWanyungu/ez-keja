import { closeDb } from '../v1/db/knex.js';
import { remindPassExpiry } from '../v1/modules/passes/reminders.js';

// Hourly. N-21 to holders whose pass ends within 24 hours, once per pass; nothing while PASS_REQUIRED is off.
try {
  console.log(JSON.stringify({ job: 'remind-pass-expiry', ...(await remindPassExpiry()) }));
} catch (err) {
  console.error('remind-pass-expiry failed', err);
  process.exitCode = 1;
} finally {
  await closeDb();
}
