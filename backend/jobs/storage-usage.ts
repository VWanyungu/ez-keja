import { closeDb } from '../v1/db/knex.js';
import { checkStorageUsage } from '../v1/modules/videos/storage-usage.js';

// Daily from cron (deploy/crontab.example): sums stored bytes and e-mails the Admins at STORAGE_SOFT_CAP_GB (N-70).
try {
  const usage = await checkStorageUsage();
  console.log(JSON.stringify({ job: 'storage-usage', ...usage }));
} catch (err) {
  console.error('storage-usage failed', err);
  process.exitCode = 1;
} finally {
  await closeDb();
}
