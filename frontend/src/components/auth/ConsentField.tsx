import { Link } from 'react-router-dom';
import { Checkbox } from '@/components/ui/checkbox';
import { useLanguage } from '@/hooks/use-language';

interface ConsentFieldProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  onBlur: () => void;
  error?: string;
}

/** The privacy-notice checkbox shared by sign-up and invite acceptance. */
export function ConsentField({ checked, onChange, onBlur, error }: ConsentFieldProps) {
  const { t } = useLanguage();
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-start gap-3 p-4">
        <Checkbox
          id="consent"
          checked={checked}
          onCheckedChange={(next) => onChange(next === true)}
          onBlur={onBlur}
          aria-invalid={error ? true : undefined}
          className="mt-0.5"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <label htmlFor="consent" className="text-[13px] leading-5">
            {t('register.consent')}
          </label>
          {/* shortcut: there is no privacy page yet, so this lands on the 404 page until one is built. */}
          <Link to="/privacy" className="w-fit text-sm font-medium text-accent-foreground hover:underline">
            {t('register.readNotice')}
          </Link>
        </div>
      </div>
      {error && (
        <p role="alert" className="px-4 text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
