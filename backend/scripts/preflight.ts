import 'dotenv/config';
import { execBun, ffmpegBin, ffprobeBin, type Exec } from '../v1/lib/video/ffmpeg.js';
import { findEnvProblems } from '../v1/lib/validate-env.js';
import { findEnvWarnings } from '../v1/lib/validate-env-storage.js';

// Run by deploy/deploy.sh after the migrations and before the API is reloaded:  bun scripts/preflight.ts
// It checks what the boot check cannot: that the things the app needs are really there. Exit code 1 on any FAIL,
// so a deploy stops before it takes the API down. It writes one throwaway object to each R2 bucket and deletes it
// again; nothing else is changed. Names only, never values, in every line it prints.

export type Level = 'ok' | 'warn' | 'fail';
export interface CheckResult {
  level: Level;
  detail: string;
}
export interface Check {
  name: string;
  run: () => Promise<CheckResult>;
}

const ok = (detail = ''): CheckResult => ({ level: 'ok', detail });
const fail = (detail: string): CheckResult => ({ level: 'fail', detail });
const warn = (detail: string): CheckResult => ({ level: 'warn', detail });

/**
 * With Cloudflare in front, nginx must take the client from CF-Connecting-IP and then OVERWRITE X-Forwarded-For
 * with it. Appending to a client-supplied header (`$proxy_add_x_forwarded_for`) lets anyone pick their own IP,
 * which defeats the rate limiter behind TRUST_PROXY=1. Pure function over `nginx -T` output.
 */
export function checkNginxConfig(dump: string): string[] {
  const problems: string[] = [];
  const text = dump.replace(/#.*$/gm, '');
  if (/proxy_set_header\s+X-Forwarded-For\s+\$proxy_add_x_forwarded_for/i.test(text)) {
    problems.push('X-Forwarded-For is appended to ($proxy_add_x_forwarded_for); overwrite it with $remote_addr');
  } else if (!/proxy_set_header\s+X-Forwarded-For\s+\$remote_addr\s*;/i.test(text)) {
    problems.push('no "proxy_set_header X-Forwarded-For $remote_addr;" found');
  }
  if (!/real_ip_header\s+CF-Connecting-IP\s*;/i.test(text)) problems.push('no "real_ip_header CF-Connecting-IP;" found (client IP would be Cloudflare)');
  if (!/proxy_set_header\s+X-Forwarded-Proto\s+/i.test(text)) problems.push('X-Forwarded-Proto is not set');
  return problems;
}

export function buildChecks(deps: { exec?: Exec; env?: NodeJS.ProcessEnv } = {}): Check[] {
  const exec = deps.exec ?? execBun;
  const env = deps.env ?? process.env;

  const binary = (label: string, bin: string): Check => ({
    name: `${label} on PATH`,
    async run() {
      try {
        const r = await exec(bin, ['-version']);
        return r.code === 0 ? ok(r.stdout.split('\n')[0]?.slice(0, 60) ?? '') : fail(`${bin} exited with ${r.code}`);
      } catch {
        return fail(`${bin} not found (apt install ffmpeg, or set FFMPEG_BIN / FFPROBE_BIN)`);
      }
    },
  });

  return [
    {
      name: 'environment',
      async run() {
        const problems = findEnvProblems(env);
        if (problems.length > 0) return fail(`missing or invalid: ${problems.join(', ')}`);
        const warnings = findEnvWarnings(env);
        return warnings.length > 0 ? warn(warnings.join(' ')) : ok();
      },
    },
    binary('ffmpeg', ffmpegBin(env)),
    binary('ffprobe', ffprobeBin(env)),
    {
      name: 'database',
      async run() {
        const { default: db, closeDb } = await import('../v1/db/knex.js');
        try {
          await db.raw('select 1');
          return ok();
        } catch (err) {
          return fail(`cannot connect (${(err as { code?: string }).code ?? 'error'})`);
        } finally {
          await closeDb();
        }
      },
    },
    {
      name: 'storage: put, head, delete in both buckets',
      async run() {
        const { getStorage, uploadDriver } = await import('../v1/lib/storage/index.js');
        if (uploadDriver(env) !== 'r2') return warn(`STORAGE_DRIVER is ${uploadDriver(env)}: nothing to check (production must use r2)`);
        const storage = getStorage();
        const stamp = `${storage.keyPrefix()}/preflight/${Date.now()}`;
        const probes = [
          { kind: 'evidence', visibility: 'restricted', mimeType: 'application/pdf' },
          // Deleting a public object also purges the CDN, so this proves the Cloudflare token works too.
          { kind: 'video', visibility: 'public', mimeType: 'video/mp4' },
        ] as const;
        try {
          for (const p of probes) {
            const key = `${stamp}-${p.visibility}`;
            const stored = await storage.put({ key, kind: p.kind, visibility: p.visibility, body: Buffer.from('preflight'), mimeType: p.mimeType, filename: 'preflight' });
            const head = await storage.head(stored);
            await storage.delete(stored);
            if (!head) return fail(`${p.visibility} bucket: object written but not found`);
          }
          return ok();
        } catch (err) {
          return fail(`${(err as Error).message}`);
        }
      },
    },
    {
      name: 'nginx forwards the real client IP',
      async run() {
        let dump: string;
        try {
          const r = await exec('nginx', ['-T']);
          if (r.code !== 0) return warn('nginx -T failed (run preflight as a user that can read the nginx config, or check it by hand)');
          dump = r.stdout + r.stderr;
        } catch {
          return warn('nginx is not on this host: check X-Forwarded-For by hand (deploy/SERVER_SETUP.md)');
        }
        const problems = checkNginxConfig(dump);
        return problems.length > 0 ? fail(problems.join('; ')) : ok();
      },
    },
  ];
}

export async function runPreflight(checks: Check[], log: (line: string) => void = console.log): Promise<boolean> {
  let allOk = true;
  for (const check of checks) {
    let result: CheckResult;
    try {
      result = await check.run();
    } catch (err) {
      result = fail((err as Error).message);
    }
    if (result.level === 'fail') allOk = false;
    log(`${result.level.toUpperCase().padEnd(4)} ${check.name}${result.detail ? `: ${result.detail}` : ''}`);
  }
  log(allOk ? 'preflight passed' : 'preflight FAILED');
  return allOk;
}

if (import.meta.main) {
  process.exit((await runPreflight(buildChecks())) ? 0 : 1);
}
