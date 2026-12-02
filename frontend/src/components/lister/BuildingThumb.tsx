import { useLanguage } from '@/hooks/use-language';
import { cn } from '@/lib/utils';
import type { PhotoUrls } from '@/types/lister';

interface BuildingThumbProps {
  photo: PhotoUrls | null;
  name: string;
  /** Size and radius, e.g. "h-16 w-22 rounded-2xl". The placeholder fills the same box. */
  className?: string;
}

/** The building's cover photo, or a tinted block while it has none. */
export function BuildingThumb({ photo, name, className }: BuildingThumbProps) {
  const { t } = useLanguage();
  return (
    <div className={cn('shrink-0 overflow-hidden bg-tint', className)}>
      {photo && <img src={photo.thumb} alt={t('lister.photoAlt', { name })} loading="lazy" className="size-full object-cover" />}
    </div>
  );
}
