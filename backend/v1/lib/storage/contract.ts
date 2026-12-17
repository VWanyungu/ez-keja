import { describe, expect, it } from 'bun:test';
import sharp from 'sharp';
import type { StorageProvider } from './types.js';

/** Behaviour every StorageProvider with a store behind it must show; run on the fake and on r2 with a stubbed fetch. */
export function storageContract(name: string, make: () => { provider: StorageProvider; reset?: () => void }) {
  describe(`StorageProvider contract: ${name}`, () => {
    it('stores a photo and serves three urls under its key', async () => {
      const { provider } = make();
      const jpeg = await sharp({ create: { width: 900, height: 600, channels: 3, background: '#369' } }).jpeg().toBuffer();
      const key = `${provider.keyPrefix()}/photos/abc`;
      const stored = await provider.put({ key, kind: 'photo', visibility: 'public', body: jpeg, mimeType: 'image/jpeg', filename: 'a.jpg' });
      expect(stored.key).toBe(key);
      expect(stored.bytes).toBeGreaterThan(0);
      const urls = provider.imageUrls(stored);
      expect(urls.thumb).not.toBe(urls.full);
      expect(urls.thumb).toContain(key);
    });

    it('deleting a missing object is not an error', async () => {
      const { provider } = make();
      const ref = { driver: provider.driver, key: 'khunt/test/evidence/none', kind: 'evidence', visibility: 'restricted' } as const;
      await provider.delete(ref);
      await provider.delete(ref);
    });

    it('head answers null for a missing object', async () => {
      const { provider } = make();
      expect(await provider.head({ driver: provider.driver, key: 'khunt/test/uploads/none/source', kind: 'video-source', visibility: 'restricted' })).toBeNull();
    });

    it('presigns an upload with a method, a url and an expiry in the future', async () => {
      const { provider } = make();
      const ticket = await provider.presignUpload({ key: 'khunt/test/uploads/v1/source', kind: 'video-source', visibility: 'restricted', mimeType: 'video/mp4', maxBytes: 1000, ttlSeconds: 600 });
      expect(['PUT', 'POST']).toContain(ticket.method);
      expect(ticket.url.startsWith('https://')).toBe(true);
      expect(ticket.expiresAt.getTime()).toBeGreaterThan(Date.now());
      expect(ticket.maxBytes).toBe(1000);
    });
  });
}
