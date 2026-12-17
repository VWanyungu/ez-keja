import type { Template } from './template-kit.js';

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

/**
 * Notification templates of storage and video: N-70 storage budget alert to Admins (N-71 to N-79 spare), en and sw.
 * Helpers are in template-kit.ts. Codes outside the range fail templates-registry.test.ts.
 * NEEDS NATIVE REVIEW (Kiswahili), like the rest of templates.ts.
 */
export const STORAGE_TEMPLATES: Record<string, Template> = {
  'N-70': (p, lang) => {
    const used = num(p.usedGb, 0);
    const soft = num(p.softCapGb, 35);
    const hard = num(p.hardCapGb, soft + 5);
    if (lang === 'sw') {
      return {
        title: 'Hifadhi ya faili inakaribia kikomo',
        body: `Faili zilizohifadhiwa zimefika GB ${used}, kikomo cha tahadhari ni GB ${soft}. Video mpya zitasimamishwa kwa GB ${hard}. Ondoa video au picha zisizohitajika.`,
      };
    }
    return {
      title: 'File storage is nearing its limit',
      body: `Stored files have reached ${used} GB, past the ${soft} GB alert level. New video uploads stop at ${hard} GB. Remove videos or photos that are no longer needed.`,
    };
  },
};
