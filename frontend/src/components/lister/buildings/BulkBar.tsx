import { Button, ButtonIcon } from '@/components/ui/button';
import { useLanguage } from '@/hooks/use-language';
import { CheckIcon } from './icons';

interface BulkBarProps {
  count: number;
  pending: boolean;
  onClear: () => void;
  onConfirm: () => void;
}

/** Shown while space types are ticked: one tap confirms every selected count as it stands. */
export function BulkBar({ count, pending, onClear, onConfirm }: BulkBarProps) {
  const { t } = useLanguage();
  return (
    <div
      role="region"
      aria-label={count === 1 ? t('lister.buildings.bulk.selectedOne') : t('lister.buildings.bulk.selectedMany', { count })}
      className="sticky top-24 z-20 flex w-fit max-w-full flex-wrap items-center gap-x-5 gap-y-2 rounded-full bg-foreground p-1.5 pl-6 text-background shadow-float"
    >
      <span aria-live="polite" className="text-sm font-medium">
        {count === 1 ? t('lister.buildings.bulk.selectedOne') : t('lister.buildings.bulk.selectedMany', { count })}
      </span>
      <button type="button" onClick={onClear} className="text-sm text-background/60 transition-colors duration-300 ease-fluid hover:text-background">
        {t('lister.buildings.bulk.clear')}
      </button>
      <Button variant="solid" size="lg" disabled={pending} onClick={onConfirm}>
        {t('lister.buildings.bulk.confirm')}
        <ButtonIcon>
          <CheckIcon />
        </ButtonIcon>
      </Button>
    </div>
  );
}
