import { useId } from 'react';
import { NotchLabel } from '@/components/shared/FormField';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useLanguage } from '@/hooks/use-language';
import { LANGUAGE_NAMES, LANGUAGES, type Language } from '@/i18n/messages';

/** The preferred-language select shared by sign-up and invite acceptance. */
export function LanguageField({ value, onChange }: { value: Language; onChange: (language: Language) => void }) {
  const { t } = useLanguage();
  const id = useId();
  return (
    <div className="relative">
      <NotchLabel htmlFor={id}>{t('auth.field.language')}</NotchLabel>
      <Select value={value} onValueChange={(next) => onChange(next as Language)}>
        <SelectTrigger
          id={id}
          className="rounded-md border border-border bg-background px-3.5 py-3 text-[15px] font-normal leading-6 transition-colors duration-300 ease-fluid focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {LANGUAGES.map((code) => (
            <SelectItem key={code} value={code}>
              {LANGUAGE_NAMES[code]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
