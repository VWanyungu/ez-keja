import type { Template } from './template-kit.js';

/**
 * Notification templates of release 2 payments and the pass (codes N-20 to N-24: N-20 pass receipt, N-21 pass expiring, N-22 payment failed, N-23 refund recorded, N-24 reconciliation anomaly, en and sw). Foundation stub: Agent P1 writes the entries,
 * in this file only. Helpers are in template-kit.ts. Codes outside the range fail templates-registry.test.ts.
 */
export const PAYMENT_TEMPLATES: Record<string, Template> = {};
