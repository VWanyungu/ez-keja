import { closeDb } from '../v1/db/knex.js';
import { accrueBuildingEarnings } from '../v1/modules/earnings/accrue.js';

// Every 15 minutes (deploy/crontab.example): KES 100 to the agent who submitted each building Admin approved. Idempotent.
try {
  console.log(JSON.stringify({ job: 'accrue-building-earnings', ...(await accrueBuildingEarnings()) }));
} catch (err) {
  console.error('accrue-building-earnings failed', err);
  process.exitCode = 1;
} finally {
  await closeDb();
}
