import { useLanguage } from '@/hooks/use-language';
import type { MessageKey } from '@/i18n/messages';
import { REGISTER_ROLES } from '@/schemas/auth';
import type { RegisterRole } from '@/types/auth';

interface RoleSelectProps {
  value: RegisterRole;
  onChange: (role: RegisterRole) => void;
}

// "Agent or caretaker" is one choice: the API files both under the agent role.
const LABELS: Record<RegisterRole, MessageKey> = {
  client: 'register.role.client',
  landlord: 'register.role.landlord',
  agent: 'register.role.agent',
};

/** Three cards backed by native radios, so arrow keys and screen readers work without extra code. */
export function RoleSelect({ value, onChange }: RoleSelectProps) {
  const { t } = useLanguage();
  return (
    <fieldset className="flex flex-col gap-2.5">
      <legend className="mb-2.5 text-sm font-medium">{t('register.role.legend')}</legend>
      <div className="grid gap-3 sm:grid-cols-3">
        {REGISTER_ROLES.map((role) => (
          <label
            key={role}
            className="flex cursor-pointer items-center rounded-md border border-border p-4 text-sm font-medium transition-colors duration-300 ease-fluid hover:bg-muted has-[:checked]:border-transparent has-[:checked]:bg-accent has-[:checked]:text-accent-foreground has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
          >
            <input
              type="radio"
              name="role"
              value={role}
              checked={value === role}
              onChange={() => onChange(role)}
              className="sr-only"
            />
            {t(LABELS[role])}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
