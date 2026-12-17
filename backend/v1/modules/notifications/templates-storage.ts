import type { Template } from './template-kit.js';

/**
 * Notification templates of storage and video (codes N-70 storage budget alert to Admins; N-71 to N-79 spare, en and sw). Foundation stub: Agent P4 writes the entries,
 * in this file only. Helpers are in template-kit.ts. Codes outside the range fail templates-registry.test.ts.
 */
export const STORAGE_TEMPLATES: Record<string, Template> = {};
