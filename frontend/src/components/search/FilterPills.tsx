import closeUrl from "@/assets/icons/close.svg";
import { useLanguage } from "@/hooks/use-language";
import { cn } from "@/lib/utils";

export interface FilterPill {
  key: string;
  label: string;
  onRemove: () => void;
}

/** The applied filters as removable chips; renders nothing when there are none. */
export function FilterPills({
  pills,
  className,
}: {
  pills: FilterPill[];
  className?: string;
}) {
  const { t } = useLanguage();
  if (pills.length === 0) return null;
  return (
    <ul
      className={cn("flex flex-wrap items-center gap-2", className)}
      aria-label={t("active.label")}
    >
      {pills.map(({ key, label, onRemove }) => (
        <li
          key={key}
          className="flex items-center gap-1.5 rounded-full border border-line bg-muted px-3 py-1.5 text-xs font-medium tracking-[0.01em]"
        >
          {label}
          <button
            type="button"
            aria-label={t("active.remove", { label })}
            onClick={onRemove}
          >
            <img src={closeUrl} alt="" className="size-3 dark:invert" />
          </button>
        </li>
      ))}
    </ul>
  );
}
