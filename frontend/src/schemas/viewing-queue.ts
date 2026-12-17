import { z } from 'zod';
import type { MessageKey } from '@/i18n/messages';
import type { MessageParams } from '@/i18n/translate';

type Translate = (key: MessageKey, params?: MessageParams) => string;

// The API's limits (backend viewing-queue/schemas.ts); keep the two in step.
export const MAX_SESSION_HOURS = 8;

/** A new viewing session. The two times are `datetime-local` values in the lister's own zone. */
export function createSessionSchema(t: Translate, now: () => number = Date.now) {
  return z
    .object({
      startsAt: z.string().min(1, t('form.required')),
      endsAt: z.string().min(1, t('form.required')),
      slotMinutes: z.number({ error: t('form.required') }).int().min(5, t('viewingQueue.form.slotRange')).max(120, t('viewingQueue.form.slotRange')),
      capacityPerSlot: z.number({ error: t('form.required') }).int().min(1, t('viewingQueue.form.capacityRange')).max(10, t('viewingQueue.form.capacityRange')),
    })
    .superRefine((v, ctx) => {
      if (!v.startsAt || !v.endsAt) return;
      const start = new Date(v.startsAt).getTime();
      const end = new Date(v.endsAt).getTime();
      if (start <= now()) ctx.addIssue({ code: 'custom', path: ['startsAt'], message: t('viewingQueue.err.VIEWING_TIME_IN_PAST') });
      if (end <= start) ctx.addIssue({ code: 'custom', path: ['endsAt'], message: t('viewingQueue.form.endAfterStart') });
      else if (end - start > MAX_SESSION_HOURS * 3_600_000) ctx.addIssue({ code: 'custom', path: ['endsAt'], message: t('viewingQueue.form.tooLong', { hours: MAX_SESSION_HOURS }) });
      else if ((end - start) / 60_000 < v.slotMinutes) ctx.addIssue({ code: 'custom', path: ['endsAt'], message: t('viewingQueue.form.oneSlot') });
    });
}

export type CreateSessionValues = z.infer<ReturnType<typeof createSessionSchema>>;

/** A short walk-in label: a first name or "Hunter 3", never contact details (the API refuses those too). */
export function walkInSchema(t: Translate) {
  return z.object({
    label: z
      .string()
      .trim()
      .min(1, t('form.required'))
      .max(40, t('viewingQueue.walkIn.tooLong'))
      .refine((v) => !/@|\d{7,}/.test(v.replace(/[\s-]/g, '')), t('viewingQueue.walkIn.noContact')),
  });
}
