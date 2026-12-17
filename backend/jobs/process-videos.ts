import { closeDb } from '../v1/db/knex.js';
import { processNextVideo } from '../v1/modules/videos/process.js';

// Every minute from cron under `nice -n 19` (deploy/crontab.example); run-job.sh holds a flock so one host runs
// one at a time. Needs ffmpeg and ffprobe on PATH (FFMPEG_BIN / FFPROBE_BIN). Only the R2 driver queues videos:
// with Cloudinary (dev) a video is published at `complete` and this job finds nothing.
const MAX_PER_RUN = 5;
const results: unknown[] = [];
try {
  for (let i = 0; i < MAX_PER_RUN; i++) {
    const outcome = await processNextVideo();
    if (outcome.status === 'idle') break;
    results.push(outcome);
  }
  console.log(JSON.stringify({ job: 'process-videos', processed: results }));
} catch (err) {
  console.error('process-videos failed', err);
  process.exitCode = 1;
} finally {
  await closeDb();
}
