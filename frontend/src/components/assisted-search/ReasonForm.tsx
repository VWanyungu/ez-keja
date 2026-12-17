import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { TextArea } from '@/components/lister/editor/fields';
import { useLanguage } from '@/hooks/use-language';
import type { MessageKey } from '@/i18n/messages';

interface ReasonFormProps {
  label: MessageKey;
  submitLabel: MessageKey;
  /** The API needs 3 to 500 characters. */
  minLength?: number;
  optional?: boolean;
  pending: boolean;
  destructive?: boolean;
  onSubmit: (reason: string) => void;
  onCancel: () => void;
}

/** An inline "say why" form: one text box, a confirm button and a way out. Used wherever a decision needs a recorded reason. */
export function ReasonForm({ label, submitLabel, minLength = 3, optional = false, pending, onSubmit, onCancel }: ReasonFormProps) {
  const { t } = useLanguage();
  const id = useId();
  const [reason, setReason] = useState('');
  const text = reason.trim();
  const valid = optional ? text.length === 0 || text.length >= minLength : text.length >= minLength;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onSubmit(text);
      }}
      className="flex flex-col gap-3"
    >
      <label htmlFor={id} className="text-sm font-medium">
        {t(label)}
      </label>
      <TextArea id={id} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} className="min-h-[88px]" />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" variant="solid" disabled={pending || !valid}>
          {t(submitLabel)}
        </Button>
        <Button type="button" variant="soft" onClick={onCancel}>
          {t('assistedSearch.action.back')}
        </Button>
      </div>
    </form>
  );
}
