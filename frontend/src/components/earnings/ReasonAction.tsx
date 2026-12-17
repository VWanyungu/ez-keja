import { useState } from 'react';
import { ReasonForm } from '@/components/assisted-search/ReasonForm';
import { Button } from '@/components/ui/button';
import type { MessageKey } from '@/i18n/messages';
import { useLanguage } from '@/hooks/use-language';

interface ReasonActionProps {
  label: MessageKey;
  reasonLabel: MessageKey;
  pending: boolean;
  onSubmit: (reason: string, done: () => void) => void;
}

/** A small button that opens a "say why" form in place (void a payout, reverse an entry). */
export function ReasonAction({ label, reasonLabel, pending, onSubmit }: ReasonActionProps) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <Button type="button" variant="soft" onClick={() => setOpen(true)}>
        {t(label)}
      </Button>
    );
  }
  return (
    <div className="w-full">
      <ReasonForm label={reasonLabel} submitLabel={label} pending={pending} onCancel={() => setOpen(false)} onSubmit={(reason) => onSubmit(reason, () => setOpen(false))} />
    </div>
  );
}
