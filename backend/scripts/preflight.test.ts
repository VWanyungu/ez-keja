import { describe, expect, it } from 'bun:test';
import { buildChecks, checkNginxConfig, runPreflight } from './preflight.js';

const good = `
  real_ip_header CF-Connecting-IP;
  location / { proxy_pass http://127.0.0.1:3000;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme; }`;

describe('checkNginxConfig', () => {
  it('accepts the overwrite form with the Cloudflare real IP header', () => {
    expect(checkNginxConfig(good)).toEqual([]);
  });
  it('rejects appending to a client-supplied X-Forwarded-For', () => {
    const bad = good.replace('$remote_addr', '$proxy_add_x_forwarded_for');
    expect(checkNginxConfig(bad)[0]).toContain('overwrite');
  });
  it('rejects a missing real_ip_header, X-Forwarded-For or proto, and ignores commented lines', () => {
    expect(checkNginxConfig('# proxy_set_header X-Forwarded-For $remote_addr;')).toHaveLength(3);
    expect(checkNginxConfig(good.replace('real_ip_header CF-Connecting-IP;', ''))).toHaveLength(1);
  });
});

describe('runPreflight', () => {
  it('fails when a binary is missing, warns without nginx, and prints names only', async () => {
    const lines: string[] = [];
    const exec = async (command: string) => {
      if (command === 'ffprobe') throw new Error('ENOENT');
      if (command === 'nginx') throw new Error('ENOENT');
      return { code: 0, stdout: 'ffmpeg version 6.1\n', stderr: '' };
    };
    const checks = buildChecks({ exec, env: { NODE_ENV: 'development' } }).filter((c) => c.name !== 'database' && !c.name.startsWith('storage'));
    expect(await runPreflight(checks, (l) => lines.push(l))).toBe(false);
    expect(lines.find((l) => l.includes('ffprobe on PATH'))).toStartWith('FAIL');
    expect(lines.find((l) => l.includes('ffmpeg on PATH'))).toStartWith('OK');
    expect(lines.find((l) => l.includes('nginx'))).toStartWith('WARN');
    expect(lines.at(-1)).toBe('preflight FAILED');
  });

  it('flags an invalid production environment with names only', async () => {
    const lines: string[] = [];
    const secret = 'do-not-print-me';
    const checks = buildChecks({ env: { NODE_ENV: 'production', PROD_DB_PASSWORD: secret } }).filter((c) => c.name === 'environment');
    expect(await runPreflight(checks, (l) => lines.push(l))).toBe(false);
    expect(lines.join('\n')).toContain('PROD_DB_HOST');
    expect(lines.join('\n')).not.toContain(secret);
  });
});
