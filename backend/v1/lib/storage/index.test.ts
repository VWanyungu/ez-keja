import { afterEach, describe, expect, it } from 'bun:test';
import { createFakeCloudinary } from '../../modules/files/fake-cloudinary.js';
import { setCloudinaryClient } from '../cloudinary.js';
import { storageContract } from './contract.js';
import { createCloudinaryProvider } from './cloudinary-adapter.js';
import { createFakeStorage } from './fake.js';
import { getStorage, refOfFile, setStorageProvider, uploadDriver } from './index.js';

afterEach(() => {
  setStorageProvider(null);
  setCloudinaryClient(null);
});

storageContract('cloudinary adapter (fake client)', () => ({
  provider: createCloudinaryProvider(() => createFakeCloudinary().client, () => 'khunt/test'),
}));

describe('uploadDriver', () => {
  it('is cloudinary when unset, so development is unchanged', () => {
    expect(uploadDriver({})).toBe('cloudinary');
    expect(uploadDriver({ STORAGE_DRIVER: ' R2 ' })).toBe('r2');
    expect(() => uploadDriver({ STORAGE_DRIVER: 's3' })).toThrow();
  });
});

describe('getStorage', () => {
  it('follows setCloudinaryClient for the cloudinary driver', async () => {
    const fake = createFakeCloudinary();
    setCloudinaryClient(fake.client);
    await getStorage('cloudinary').delete({ driver: 'cloudinary', key: 'a/b', kind: 'photo', visibility: 'public' });
    expect(fake.destroyed).toEqual([{ publicId: 'a/b', resourceType: 'image', deliveryType: 'upload' }]);
  });

  it('is replaced by a test provider', () => {
    const fake = createFakeStorage();
    setStorageProvider(fake.provider);
    expect(getStorage('r2')).toBe(fake.provider);
  });

  it('refuses to run in production unless new uploads go to R2', () => {
    const before = { node: process.env.NODE_ENV, driver: process.env.STORAGE_DRIVER };
    process.env.NODE_ENV = 'production';
    delete process.env.STORAGE_DRIVER;
    try {
      expect(() => getStorage('cloudinary')).toThrow();
    } finally {
      process.env.NODE_ENV = before.node;
      if (before.driver !== undefined) process.env.STORAGE_DRIVER = before.driver;
    }
  });
});

describe('refOfFile', () => {
  const base = { storage_driver: 'r2', format: 'webp' } as const;
  it('derives the kind from the row', () => {
    expect(refOfFile({ ...base, public_id: 'k', resource_type: 'image', delivery_type: 'upload' }).kind).toBe('photo');
    expect(refOfFile({ ...base, public_id: 'k', resource_type: 'raw', delivery_type: 'authenticated' }).kind).toBe('evidence');
    expect(refOfFile({ ...base, public_id: 'k', resource_type: 'image', delivery_type: 'authenticated' }).kind).toBe('evidence');
    expect(refOfFile({ ...base, public_id: 'k', resource_type: 'video', delivery_type: 'upload' }).kind).toBe('video');
    expect(refOfFile({ ...base, public_id: 'k', resource_type: 'video', delivery_type: 'authenticated' })).toMatchObject({ kind: 'video-source', visibility: 'restricted' });
  });
});
