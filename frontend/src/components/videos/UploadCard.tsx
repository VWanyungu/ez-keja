import { useMemo, useRef, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { Bezel } from '@/components/lister/Bezel';
import { FIELD, Field, SectionHeader } from '@/components/lister/editor/fields';
import { UploadIcon } from '@/components/lister/icons';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { ApiError } from '@/api/client';
import { failureOf, useUploadVideo } from '@/hooks/queries/use-videos';
import { useLanguage } from '@/hooks/use-language';
import type { SpaceType } from '@/types/lister';
import { checkDuration, checkFile, formatMegabytes, readDuration, VIDEO_ACCEPT, VIDEO_MAX_BYTES, VIDEO_MAX_PER_BUILDING, VIDEO_MAX_SECONDS, videoContentType, type FileProblem } from './file-checks';
import { createUploadSchema, type UploadFormValues } from './upload-schema';

interface UploadCardProps {
  buildingId: string;
  /** The units a tour can be about. */
  spaceTypes: Pick<SpaceType, 'id' | 'name'>[];
  /** Tours that count against the cap (not failed, not removed). */
  used: number;
}

const DEFAULTS: UploadFormValues = { title: '', spaceTypeId: '', consent: false };

/** The "Add a video" form: pick, check in the browser, send straight to storage, then finish. For agents and Admins. */
export function UploadCard({ buildingId, spaceTypes, used }: UploadCardProps) {
  const { t } = useLanguage();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [problem, setProblem] = useState<FileProblem | null>(null);
  const [checking, setChecking] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const upload = useUploadVideo(buildingId);
  const resolver = useMemo(() => zodResolver(createUploadSchema(t)), [t]);
  const form = useForm<UploadFormValues>({ resolver, defaultValues: DEFAULTS });
  const { errors } = form.formState;

  const atCap = used >= VIDEO_MAX_PER_BUILDING;
  const busy = upload.isPending;

  const pick = async (chosen: File | undefined) => {
    setFailure(null);
    setFile(chosen ?? null);
    setProblem(null);
    if (!chosen) return;
    const early = checkFile(chosen);
    if (early) return setProblem(early);
    setChecking(true);
    const found = checkDuration(await readDuration(chosen));
    setChecking(false);
    setProblem(found);
  };

  const problemText = (): string | null => {
    if (problem === 'type') return t('videos.upload.errorType');
    if (problem === 'size') return t('videos.upload.errorSize', { size: formatMegabytes(file?.size ?? 0), max: VIDEO_MAX_BYTES / (1024 * 1024) });
    if (problem === 'duration') return t('videos.upload.errorDuration', { seconds: VIDEO_MAX_SECONDS });
    return null;
  };

  const submit = form.handleSubmit(async (values) => {
    const contentType = file && videoContentType(file);
    if (!file || !contentType || problem || checking) return;
    setFailure(null);
    try {
      const video = await upload.mutateAsync({
        file,
        input: {
          filename: file.name,
          contentType,
          sizeBytes: file.size,
          consent: true,
          ...(values.title ? { title: values.title } : {}),
          ...(values.spaceTypeId ? { spaceTypeId: values.spaceTypeId } : {}),
        },
      });
      toast.success(t(video.status === 'ready' ? 'videos.upload.done' : 'videos.upload.queued'));
      form.reset(DEFAULTS);
      setFile(null);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return setFailure(t('videos.upload.cancelled'));
      const kind = failureOf(err);
      setFailure(kind === 'budget' ? t('videos.upload.budget') : kind === 'type' ? t('videos.upload.errorType') : kind === 'transfer' ? t('videos.upload.transferFailed') : err instanceof ApiError ? err.message : t('error.default'));
    }
  });

  const percent = Math.round(upload.progress * 100);
  const status =
    upload.phase === 'uploading' ? t('videos.upload.sending', { percent }) : upload.phase === 'finalising' ? t('videos.upload.finishing') : busy ? t('videos.upload.preparing') : null;

  return (
    <Bezel innerClassName="flex flex-col gap-6 p-6 md:p-8">
      <SectionHeader title={t('videos.upload.title')} />
      <p className="-mt-3 text-sm leading-6 text-muted-foreground">
        {t('videos.upload.limits', { size: VIDEO_MAX_BYTES / (1024 * 1024), seconds: VIDEO_MAX_SECONDS, count: used, max: VIDEO_MAX_PER_BUILDING })}
      </p>

      {atCap ? (
        <p role="status" className="rounded-2xl bg-muted/60 px-5 py-4 text-sm leading-6 text-muted-foreground">
          {t('videos.upload.capReached', { max: VIDEO_MAX_PER_BUILDING })}
        </p>
      ) : (
        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          <div className="flex flex-col gap-1.5">
            <span id="video-file-label" className="text-sm font-medium">
              {t('videos.upload.fileLabel')}
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" variant="soft" disabled={busy} aria-describedby="video-file-name" onClick={() => input.current?.click()} className="gap-2 px-4 py-2.5">
                <UploadIcon className="size-4" />
                {file ? t('videos.upload.change') : t('videos.upload.choose')}
              </Button>
              <span id="video-file-name" className="min-w-0 truncate text-sm text-muted-foreground">
                {checking ? t('videos.upload.checking') : file ? `${file.name} · ${formatMegabytes(file.size)}` : ''}
              </span>
            </div>
            <input ref={input} type="file" accept={VIDEO_ACCEPT} hidden aria-labelledby="video-file-label" onChange={(e) => void pick(e.target.files?.[0])} />
            {problemText() && (
              <p role="alert" className="text-xs text-destructive">
                {problemText()}
              </p>
            )}
          </div>

          <Field label={t('videos.upload.titleLabel')} error={errors.title?.message}>
            {(id) => <Input id={id} maxLength={80} placeholder={t('videos.upload.titlePlaceholder')} aria-invalid={errors.title ? true : undefined} disabled={busy} className={FIELD} {...form.register('title')} />}
          </Field>

          {spaceTypes.length > 0 && (
            <Field label={t('videos.upload.unitLabel')}>
              {(id) => (
                <select id={id} disabled={busy} className={`${FIELD} px-3.5 py-3 text-[15px] leading-6 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary`} {...form.register('spaceTypeId')}>
                  <option value="">{t('videos.manage.wholeBuilding')}</option>
                  {spaceTypes.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}

          <div className="flex flex-col gap-1.5">
            <div className="flex items-start gap-3">
              <Controller
                control={form.control}
                name="consent"
                render={({ field }) => (
                  <Checkbox id="video-consent" checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} disabled={busy} aria-invalid={errors.consent ? true : undefined} className="mt-0.5" />
                )}
              />
              <label htmlFor="video-consent" className="text-sm leading-6">
                {t('videos.upload.consent')}
              </label>
            </div>
            {errors.consent && (
              <p role="alert" className="text-xs text-destructive">
                {errors.consent.message}
              </p>
            )}
          </div>

          {busy && (
            <div className="flex flex-col gap-2">
              <div role="progressbar" aria-label={t('videos.upload.title')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={upload.phase === 'uploading' ? percent : undefined} className="h-1.5 overflow-hidden rounded-full bg-muted">
                <div
                  style={{ transform: `scaleX(${upload.phase === 'uploading' ? upload.progress : upload.phase === 'finalising' ? 1 : 0})` }}
                  className="h-full origin-left rounded-full bg-primary transition-transform duration-300 ease-fluid motion-reduce:transition-none"
                />
              </div>
              <p role="status" className="text-sm text-muted-foreground">
                {status}
              </p>
            </div>
          )}

          {failure && (
            <p role="alert" className="text-sm text-destructive">
              {failure}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant="solid" size="default" disabled={busy || checking || !file || Boolean(problem)} className="px-6 py-3">
              {failure && !busy ? t('videos.upload.retry') : t('videos.upload.submit')}
            </Button>
            {upload.phase === 'uploading' && (
              <Button type="button" variant="soft" onClick={upload.cancel} className="px-5 py-3">
                {t('videos.upload.cancel')}
              </Button>
            )}
          </div>
        </form>
      )}
    </Bezel>
  );
}
