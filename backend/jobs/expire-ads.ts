import { closeDb } from '../v1/db/knex.js';
import { expireAds } from '../v1/modules/ads/expire.js';

// Daily 00:10 from cron (deploy/crontab.example). Ends rows past their end date and warns the Admins 7 days before an end.
try {
  console.log(JSON.stringify({ job: 'expire-ads', ...(await expireAds()) }));
} catch (err) {
  console.error('expire-ads failed', err);
  process.exitCode = 1;
} finally {
  await closeDb();
}
