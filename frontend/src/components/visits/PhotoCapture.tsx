import { useEffect, useState } from 'react';
import { UploadIcon } from '@/components/lister/icons';
import { Button } from '@/components/ui/button';
import { useUploadVisitPhoto } from '@/hooks/queries/use-visits';
import { useFormat } from '@/hooks/use-format';
import { useLanguage } from '@/hooks/use-language';
import { stripPhotoMetadata } from '@/lib/photo';
import type { VisitPhoto } from '@/types/visits';

interface PhotoCaptureProps {
  /** The uploaded photo's id and server stamp, or null while there is none (or after a retake). */
  value: VisitPhoto | null;
  onChange: (photo: VisitPhoto | null) => void;
}

/** Take (or pick) one photo of the building. It is uploaded at once; the server stamps the time and nothing about the place is sent. */
export function PhotoCapture({ value, onChange }: PhotoCaptureProps) {
  const { t } = useLanguage();
  const format = useFormat();
  const upload = useUploadVisitPhoto();
  const [preview, setPreview] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  async function choose(file: File | undefined) {
    if (!file) return;
    setPreparing(true);
    const clean = await stripPhotoMetadata(file);
    setPreparing(false);
    upload.mutate(clean, {
      onSuccess: (photo) => {
        setPreview(URL.createObjectURL(clean));
        onChange(photo);
      },
    });
  }

  const busy = preparing || upload.isPending;
  return (
    <div className="flex flex-col gap-3">
      {value && preview ? (
        <>
          <img src={preview} alt={t('visits.photo.alt')} className="max-h-72 w-full rounded-2xl object-cover" />
          <p className="text-sm text-muted-foreground">{t('visits.photo.stamped', { time: format.dateTime(value.uploadedAt) })}</p>
          <Button type="button" variant="soft" className="w-fit" onClick={() => onChange(null)}>
            {t('visits.photo.retake')}
          </Button>
        </>
      ) : (
        <label className="flex min-h-40 cursor-pointer flex-col items-center justify-center gap-3 rounded-[1.5rem] bg-muted px-4 py-6 text-center transition-colors duration-500 ease-fluid focus-within:ring-2 focus-within:ring-ring hover:bg-tint">
          <input type="file" accept="image/jpeg,image/png" capture="environment" className="sr-only" disabled={busy} onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ''; }} />
          <span className="flex size-12 items-center justify-center rounded-full bg-card">
            <UploadIcon />
          </span>
          <span className="text-sm font-medium text-primary">{busy ? t('visits.photo.uploading') : t('visits.photo.take')}</span>
          <span className="max-w-xs text-xs text-muted-foreground">{t('visits.photo.noLocation')}</span>
        </label>
      )}
    </div>
  );
}
