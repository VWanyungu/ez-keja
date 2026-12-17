import { z } from 'zod';
import type { MessageKey } from '@/i18n/messages';
import type { MessageParams } from '@/i18n/translate';

type Translate = (key: MessageKey, params?: MessageParams) => string;

// Limits mirror backend/v1/modules/videos (title <= 80). The file itself is checked in file-checks.ts.
export function createUploadSchema(t: Translate) {
  return z.object({
    title: z.string().trim().max(80, t('videos.upload.titleTooLong')),
    spaceTypeId: z.string(),
    consent: z.boolean().refine((v) => v, t('videos.upload.consentRequired')),
  });
}

export type UploadFormValues = z.infer<ReturnType<typeof createUploadSchema>>;
