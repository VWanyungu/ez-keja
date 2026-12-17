import { describe, expect, it } from 'bun:test';
import { EVENT_CODE_RANGES } from './template-kit.js';
import { ASSISTED_TEMPLATES } from './templates-assisted.js';
import { ENGAGEMENT_TEMPLATES } from './templates-engagement.js';
import { PAYMENT_TEMPLATES } from './templates-payments.js';
import { STORAGE_TEMPLATES } from './templates-storage.js';

// Release 2 allocation: each area defines templates only inside its own N-code range, so two areas can
// never claim the same code (Documentation/architecture/release2/00-reconciliation.md).
const maps = {
  payments: PAYMENT_TEMPLATES,
  assisted: ASSISTED_TEMPLATES,
  engagement: ENGAGEMENT_TEMPLATES,
  storage: STORAGE_TEMPLATES,
} as const;

describe('notification template code ranges', () => {
  it.each(Object.keys(maps) as Array<keyof typeof maps>)('%s defines codes inside its range only', (area) => {
    const [low, high] = EVENT_CODE_RANGES[area];
    for (const code of Object.keys(maps[area])) {
      const n = /^N-(\d{2})$/.exec(code)?.[1];
      expect(n, code).toBeDefined();
      expect(Number(n), code).toBeGreaterThanOrEqual(low);
      expect(Number(n), code).toBeLessThanOrEqual(high);
    }
  });

  it('ranges do not overlap', () => {
    const all = Object.values(EVENT_CODE_RANGES).sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < all.length; i++) expect(all[i]![0]).toBeGreaterThan(all[i - 1]![1]);
  });
});
