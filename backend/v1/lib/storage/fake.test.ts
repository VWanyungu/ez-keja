import { describe, expect, it } from 'bun:test';
import { storageContract } from './contract.js';
import { createFakeStorage } from './fake.js';

storageContract('fake', () => ({ provider: createFakeStorage().provider }));

describe('fake storage', () => {
  it('records a public delete as a cache purge', async () => {
    const fake = createFakeStorage();
    await fake.provider.delete({ driver: 'r2', key: 'k', kind: 'photo', visibility: 'public' });
    expect(fake.purges).toEqual([['k']]);
  });
});
