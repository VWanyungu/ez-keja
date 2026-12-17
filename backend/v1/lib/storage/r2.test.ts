import { describe, expect, it } from 'bun:test';
import sharp from 'sharp';
import { storageContract } from './contract.js';
import { createR2Provider } from './r2.js';

const config = {
  accountId: 'acct', accessKeyId: 'AKID', secretAccessKey: 'secret',
  bucketPublic: 'pub', bucketPrivate: 'priv', publicBaseUrl: 'https://media.example.test/',
  zoneId: 'zone', apiToken: 'cf-token', keyPrefix: 'khunt/test',
};

interface Seen { method: string; url: string; headers: Headers; }

/** A stub of the S3 and Cloudflare APIs: stores bodies by URL, answers 404 for what it never saw. */
function stubFetch(opts: { purgeStatus?: number } = {}) {
  const store = new Map<string, number>();
  const seen: Seen[] = [];
  const fetchFn = (async (input: Request | string, init?: RequestInit) => {
    const req = new Request(input, init);
    seen.push({ method: req.method, url: req.url, headers: req.headers });
    if (req.url.startsWith('https://api.cloudflare.com')) {
      const ok = (opts.purgeStatus ?? 200) < 400;
      return new Response(JSON.stringify({ success: ok }), { status: opts.purgeStatus ?? 200 });
    }
    if (req.method === 'PUT') { store.set(req.url, (await req.arrayBuffer()).byteLength); return new Response(null, { status: 200 }); }
    if (req.method === 'DELETE') { store.delete(req.url); return new Response(null, { status: 204 }); }
    if (req.method === 'HEAD') {
      return store.has(req.url) ? new Response(null, { status: 200, headers: { 'content-length': String(store.get(req.url)), 'content-type': 'video/mp4' } }) : new Response(null, { status: 404 });
    }
    return new Response('ftypisom', { status: 206 });
  }) as unknown as typeof fetch;
  return { fetchFn, seen, store };
}

storageContract('r2 (stubbed fetch)', () => ({ provider: createR2Provider(config, stubFetch().fetchFn) }));

describe('r2 provider', () => {
  it('puts three variants with immutable cache headers and WebP content type', async () => {
    const { fetchFn, seen } = stubFetch();
    const r2 = createR2Provider(config, fetchFn);
    const jpeg = await sharp({ create: { width: 1000, height: 500, channels: 3, background: '#111' } }).jpeg().toBuffer();
    const stored = await r2.put({ key: 'khunt/test/photos/p1', kind: 'photo', visibility: 'public', body: jpeg, mimeType: 'image/jpeg', filename: 'x.jpg' });
    const puts = seen.filter((s) => s.method === 'PUT');
    expect(puts.map((p) => p.url)).toEqual(['thumb', 'medium', 'full'].map((v) => `https://acct.r2.cloudflarestorage.com/pub/khunt/test/photos/p1/${v}.webp`));
    for (const p of puts) {
      expect(p.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
      expect(p.headers.get('content-type')).toBe('image/webp');
      expect(p.headers.get('authorization')).toStartWith('AWS4-HMAC-SHA256');
    }
    expect(stored).toMatchObject({ driver: 'r2', mimeType: 'image/webp', format: 'webp', width: 1000, height: 500 });
    expect(r2.imageUrls(stored).thumb).toBe('https://media.example.test/khunt/test/photos/p1/thumb.webp');
  });

  it('keeps restricted objects in the private bucket with no-store', async () => {
    const { fetchFn, seen } = stubFetch();
    const r2 = createR2Provider(config, fetchFn);
    await r2.put({ key: 'khunt/test/evidence/e1.pdf', kind: 'evidence', visibility: 'restricted', body: Buffer.from('%PDF-1.4'), mimeType: 'application/pdf', filename: 'e.pdf' });
    expect(seen[0]!.url).toBe('https://acct.r2.cloudflarestorage.com/priv/khunt/test/evidence/e1.pdf');
    expect(seen[0]!.headers.get('cache-control')).toBe('private, no-store');
  });

  it('refuses a restricted photo or a public evidence file', async () => {
    const r2 = createR2Provider(config, stubFetch().fetchFn);
    await expect(r2.put({ key: 'k', kind: 'photo', visibility: 'restricted', body: Buffer.alloc(1), mimeType: 'image/jpeg', filename: 'a' })).rejects.toThrow();
    await expect(r2.put({ key: 'k', kind: 'evidence', visibility: 'public', body: Buffer.alloc(1), mimeType: 'image/png', filename: 'a' })).rejects.toThrow();
  });

  it('delete removes every variant, is repeatable, then purges the CDN', async () => {
    const { fetchFn, seen } = stubFetch();
    const r2 = createR2Provider(config, fetchFn);
    const ref = { driver: 'r2', key: 'khunt/test/photos/p1', kind: 'photo', visibility: 'public' } as const;
    await r2.delete(ref);
    await r2.delete(ref);
    expect(seen.filter((s) => s.method === 'DELETE')).toHaveLength(6);
    const purge = seen.filter((s) => s.url.includes('purge_cache'));
    expect(purge).toHaveLength(2);
    expect(purge[0]!.headers.get('authorization')).toBe('Bearer cf-token');
  });

  it('a failed cache purge makes delete throw, so purged_at is not set and the next night retries', async () => {
    const r2 = createR2Provider(config, stubFetch({ purgeStatus: 500 }).fetchFn);
    await expect(r2.delete({ driver: 'r2', key: 'khunt/test/photos/p1', kind: 'photo', visibility: 'public' })).rejects.toMatchObject({ status: 502 });
  });

  it('does not purge the CDN for a private object, and fails loudly without Cloudflare credentials for a public one', async () => {
    const { fetchFn, seen } = stubFetch();
    await createR2Provider(config, fetchFn).delete({ driver: 'r2', key: 'khunt/test/uploads/v/source', kind: 'video-source', visibility: 'restricted' });
    expect(seen.some((s) => s.url.includes('purge_cache'))).toBe(false);
    const bare = createR2Provider({ ...config, zoneId: undefined, apiToken: undefined }, stubFetch().fetchFn);
    await expect(bare.delete({ driver: 'r2', key: 'k', kind: 'video', visibility: 'public' })).rejects.toMatchObject({ code: 'STORAGE_ERROR' });
  });

  it('presigns a PUT to the private bucket that expires', async () => {
    const r2 = createR2Provider(config, stubFetch().fetchFn);
    const ticket = await r2.presignUpload({ key: 'khunt/test/uploads/v1/source', kind: 'video-source', visibility: 'restricted', mimeType: 'video/mp4', maxBytes: 5, ttlSeconds: 600 });
    const url = new URL(ticket.url);
    expect(ticket.method).toBe('PUT');
    expect(url.host).toBe('acct.r2.cloudflarestorage.com');
    expect(url.pathname).toBe('/priv/khunt/test/uploads/v1/source');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('600');
    expect(url.searchParams.get('X-Amz-Signature')).toBeTruthy();
    expect(url.searchParams.get('X-Amz-Credential')).toStartWith('AKID/');
  });

  it('head reports size, and null when missing; readRange asks for an inclusive range', async () => {
    const { fetchFn, seen } = stubFetch();
    const r2 = createR2Provider(config, fetchFn);
    const ref = { driver: 'r2', key: 'khunt/test/videos/v/video.mp4', kind: 'video', visibility: 'public' } as const;
    expect(await r2.head(ref)).toBeNull();
    await r2.put({ key: ref.key, kind: 'video', visibility: 'public', body: Buffer.alloc(10), mimeType: 'video/mp4', filename: 'v.mp4' });
    expect(await r2.head(ref)).toMatchObject({ bytes: 10 });
    await r2.readRange(ref, 0, 31);
    expect(seen.at(-1)!.headers.get('range')).toBe('bytes=0-31');
  });

  it('signs a private download and leaves a public url unsigned', async () => {
    const r2 = createR2Provider(config, stubFetch().fetchFn);
    const url = await r2.signedDownloadUrl({ driver: 'r2', key: 'khunt/test/evidence/e1', kind: 'evidence', visibility: 'restricted' }, 300);
    expect(new URL(url).searchParams.get('X-Amz-Expires')).toBe('300');
    expect(await r2.signedDownloadUrl({ driver: 'r2', key: 'k', kind: 'video', visibility: 'public' }, 300)).toBe('https://media.example.test/k');
  });
});
