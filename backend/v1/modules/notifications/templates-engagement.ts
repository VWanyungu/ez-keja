import type { Template } from './template-kit.js';

/**
 * Notification templates of viewing queue, vacancy alerts, reviews and advertising (codes N-50 vacancy alert, N-51 review notice, N-52 ads ending, N-53 viewing booking and queue; N-54 to N-69 spare, en and sw). Foundation stub: Agent P3 writes the entries,
 * in this file only. Helpers are in template-kit.ts. Codes outside the range fail templates-registry.test.ts.
 */
export const ENGAGEMENT_TEMPLATES: Record<string, Template> = {};
