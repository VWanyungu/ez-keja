import { useRef, useState } from 'react';
import { toast } from 'sonner';
import closeUrl from '@/assets/icons/close.svg';
import { UploadIcon } from '@/components/lister/icons';
import { useLanguage } from '@/hooks/use-language';
import { cn } from '@/lib/utils';
import type { Photo } from '@/types/lister';

const ACCEPT = ['image/jpeg', 'image/png'];
const TILE = 'size-[88px] shrink-0 rounded-2xl sm:h-[88px] sm:w-[118px]';

interface PhotoGridProps {
  label: string;
  hint?: string;
  photos: Photo[];
  /** Sends one file; the mutation hooks already toast an API error, so a rejection is not handled here. */
  onUpload: (file: File) => Promise<unknown>;
  onRemove: (photoId: string) => void;
  removingId?: string | null;
  className?: string;
}

/** Thumbnails with a remove button, then a filled "Add photos" tile. JPEG and PNG only. */
export function PhotoGrid({ label, hint, photos, onUpload, onRemove, removingId, className }: PhotoGridProps) {
  const { t } = useLanguage();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);

  const pick = (files: FileList | null) => {
    const chosen = Array.from(files ?? []);
    const valid = chosen.filter((file) => ACCEPT.includes(file.type));
    if (valid.length < chosen.length) toast.error(t('lister.editor.photos.type'));
    setUploading((n) => n + valid.length);
    for (const file of valid) {
      onUpload(file)
        .catch(() => undefined)
        .finally(() => setUploading((n) => n - 1));
    }
    if (input.current) input.current.value = '';
  };

  return (
    <div className={cn('flex flex-col gap-3', className)}>
      <span className="text-sm font-medium">{label}</span>
      <ul className="flex flex-wrap gap-3">
        {photos.map((photo, index) => (
          <li key={photo.id} className={cn(TILE, 'relative overflow-hidden bg-tint transition-opacity duration-500 ease-fluid', removingId === photo.id && 'opacity-40')}>
            <img src={photo.urls.thumb} alt={t('lister.editor.photos.alt', { label, number: index + 1 })} loading="lazy" className="size-full object-cover" />
            <button
              type="button"
              aria-label={t('lister.editor.photos.remove', { label, number: index + 1 })}
              disabled={removingId === photo.id}
              onClick={() => onRemove(photo.id)}
              className="absolute right-1.5 top-1.5 flex size-6 items-center justify-center rounded-full bg-card/90 shadow-panel transition-transform duration-500 ease-fluid hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-90"
            >
              <img src={closeUrl} alt="" className="size-2.5 dark:invert" />
            </button>
          </li>
        ))}
        {Array.from({ length: uploading }, (_, i) => (
          <li key={`pending-${i}`} role="status" aria-label={t('lister.editor.photos.uploading')} className={cn(TILE, 'flex animate-pulse items-center justify-center bg-muted')}>
            <span className="size-2 rounded-full bg-primary" />
          </li>
        ))}
        <li>
          <button
            type="button"
            onClick={() => input.current?.click()}
            className={cn(
              TILE,
              'flex flex-col items-center justify-center gap-1.5 bg-muted text-xs font-medium text-muted-foreground transition-[transform,background-color,color] duration-500 ease-fluid hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97]',
            )}
          >
            <UploadIcon />
            {t('lister.editor.photos.add')}
          </button>
          <input ref={input} type="file" accept={ACCEPT.join(',')} multiple hidden onChange={(e) => pick(e.target.files)} />
        </li>
      </ul>
      {hint && <p className="text-xs leading-5 text-muted-foreground">{hint}</p>}
    </div>
  );
}
