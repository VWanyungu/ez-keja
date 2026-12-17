import { useId } from 'react';
import { Button } from '@/components/ui/button';
import { useUploadAdImage } from '@/hooks/queries/use-ads';
import { useLanguage } from '@/hooks/use-language';

interface AdImageFieldProps {
  /** The current image (a saved one or a fresh upload). */
  url: string | null;
  /** Called with the new file's id and URL after a successful upload. */
  onUploaded: (image: { fileId: string; url: string }) => void;
  /** The banner size of the chosen slot, as a hint ("728 x 90"). */
  sizeHint?: string;
}

/** Upload a banner image and preview it. The server checks the type against the file's bytes; a 415 or 413 shows as a toast. */
export function AdImageField({ url, onUploaded, sizeHint }: AdImageFieldProps) {
  const { t } = useLanguage();
  const upload = useUploadAdImage();
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium">{t('ads.form.image')}</span>
      {url ? <img src={url} alt={t('ads.form.imagePreview')} className="max-h-40 w-fit max-w-full rounded-xl" /> : <p className="text-sm text-muted-foreground">{t('ads.form.noImage')}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <input
          id={id}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="peer sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) upload.mutate(file, { onSuccess: (image) => onUploaded({ fileId: image.fileId, url: image.url }) });
          }}
        />
        <Button asChild variant="soft" className="cursor-pointer px-4 py-1.5 peer-focus-visible:ring-2 peer-focus-visible:ring-ring">
          <label htmlFor={id}>{upload.isPending ? t('ads.form.uploading') : url ? t('ads.form.replaceImage') : t('ads.form.chooseImage')}</label>
        </Button>
        {sizeHint && <p className="text-xs text-muted-foreground">{t('ads.form.sizeHint', { size: sizeHint })}</p>}
      </div>
    </div>
  );
}
