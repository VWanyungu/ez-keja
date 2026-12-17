import type { Template } from './template-kit.js';

/**
 * Notification templates of assisted search, earnings, visits and tips (codes N-30 to N-36, N-40, N-41, N-43, N-44 (N-34, N-37 to N-39, N-42, N-45 to N-49 spare), en and sw). Foundation stub: Agent P2 writes the entries,
 * in this file only. Helpers are in template-kit.ts. Codes outside the range fail templates-registry.test.ts.
 */
export const ASSISTED_TEMPLATES: Record<string, Template> = {};
