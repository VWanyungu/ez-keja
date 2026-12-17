import { closeDb } from '../v1/db/knex.js';
import { sweepPendingCharges } from '../v1/modules/payments/service.js';

// Every minute (deploy/crontab.example, through run-job.sh with a flock). Settles charges whose callback was
// lost (STK Query), fails pushes the provider never confirmed and expires stale ones. Idempotent and safe on
// two instances (rows are claimed with SKIP LOCKED).
try {
  console.log(JSON.stringify({ job: 'settle-payments', ...(await sweepPendingCharges()) }));
} catch (err) {
  console.error('settle-payments failed', err);
  process.exitCode = 1;
} finally {
  await closeDb();
}
