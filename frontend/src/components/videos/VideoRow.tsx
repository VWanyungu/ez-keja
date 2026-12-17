import { useState } from 'react';
import { FIELD } from '@/components/lister/editor/fields';
import { Pill, type PillProps } from '@/components/lister/Pill';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useLanguage } from '@/hooks/use-language';
import type { MessageKey } from '@/i18n/messages';
import { cn } from '@/lib/utils';
import type { ManagedVideo, VideoStatus } from '@/types/videos';
import { formatDuration, formatFilmed } from './file-checks';
import { VideoPlayer } from './VideoPlayer';

const TONE: Record<VideoStatus, NonNullable<PillProps['tone']>> = { uploading: 'neutral', processing: 'amber', ready: 'teal', failed: 'red', removed: 'neutral' };

const FAIL_KEYS = {
  too_large: 'videos.fail.too_large',
  unsupported_type: 'videos.fail.unsupported_type',
  too_long: 'videos.fail.too_long',
  unreadable: 'videos.fail.unreadable',
} as const satisfies Record<string, MessageKey>;

/** The backend stores a code; anything else it adds later falls back to the generic sentence. */
const failText = (code: string | null, t: (key: MessageKey) => string) =>
  t(code && code in FAIL_KEYS ? FAIL_KEYS[code as keyof typeof FAIL_KEYS] : 'videos.status.failedDefault');

interface VideoRowProps {
  video: ManagedVideo;
  /** The unit it is about, when it names one. */
  unitName?: string | null;
  /** Agents and Admins may remove; landlords only watch. */
  canRemove: boolean;
  /** Admin takedowns need a reason; an agent removing their own upload does not. */
  requireReason: boolean;
  removing: boolean;
  onRemove: (reason: string) => void;
}

/** One tour in the uploader's list: poster, name, status, and what can be done with it. */
export function VideoRow({ video, unitName, canRemove, requireReason, removing, onRemove }: VideoRowProps) {
  const { t, language } = useLanguage();
  const [watching, setWatching] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState('');
  const title = video.title?.trim() || t('videos.untitled');
  const filmed = formatFilmed(video.recordedAt, language);
  const meta = [video.durationSeconds != null && formatDuration(video.durationSeconds), unitName && t('videos.manage.unit', { name: unitName }), filmed && t('videos.filmed', { date: filmed })].filter(Boolean);
  const detail = video.status === 'failed' ? failText(video.failReason, t) : video.status === 'processing' ? t('videos.status.processingHint') : null;

  return (
    <li className="flex flex-col gap-3 rounded-2xl bg-muted/60 p-3 sm:p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:gap-4">
        <div className="flex min-w-0 flex-1 items-start gap-3 sm:gap-4">
          <div className="aspect-video w-24 shrink-0 overflow-hidden rounded-xl bg-muted sm:w-32">
            {video.poster && <img src={video.poster.thumb} alt="" loading="lazy" className="size-full object-cover" />}
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h3 className="truncate text-[15px] font-medium leading-6">{title}</h3>
            {meta.length > 0 && <p className="text-xs text-muted-foreground">{meta.join(' · ')}</p>}
            <Pill tone={TONE[video.status]}>
              {video.status === 'processing' && <span aria-hidden className="mr-1.5 size-1.5 animate-pulse rounded-full bg-current motion-reduce:animate-none" />}
              {t(`videos.status.${video.status}`)}
            </Pill>
            {detail && <p className={cn('text-xs leading-5', video.status === 'failed' ? 'text-destructive' : 'text-muted-foreground')}>{detail}</p>}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          {video.status === 'ready' && video.url && (
            <Button type="button" variant="ghost" aria-expanded={watching} onClick={() => setWatching((v) => !v)}>
              {watching ? t('videos.manage.hidePreview') : t('videos.manage.preview')}
            </Button>
          )}
          {canRemove && video.status !== 'removed' && !confirming && (
            <Button type="button" variant="ghost" className="text-destructive" onClick={() => setConfirming(true)}>
              {t('videos.manage.remove')}
            </Button>
          )}
        </div>
      </div>

      {watching && video.url && <VideoPlayer src={video.url} poster={video.poster} title={title} durationSeconds={video.durationSeconds} />}

      {confirming && (
        <form
          aria-label={t('videos.manage.removeTitle', { title })}
          className="flex flex-col gap-3 rounded-xl bg-background p-3 sm:flex-row sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            onRemove(reason.trim() || t('videos.manage.defaultReason'));
          }}
        >
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <label htmlFor={`reason-${video.id}`} className="text-sm font-medium">
              {t('videos.manage.reason')}
            </label>
            <Input id={`reason-${video.id}`} value={reason} maxLength={200} required={requireReason} onChange={(e) => setReason(e.target.value)} className={cn(FIELD, 'bg-muted')} />
            <p className="text-xs text-muted-foreground">{t('videos.manage.reasonHint')}</p>
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="soft" onClick={() => setConfirming(false)}>
              {t('videos.manage.cancel')}
            </Button>
            <Button type="submit" variant="solid" disabled={removing || (requireReason && reason.trim() === '')} className="bg-destructive text-white hover:bg-destructive/90">
              {t('videos.manage.confirmRemove')}
            </Button>
          </div>
        </form>
      )}
    </li>
  );
}
