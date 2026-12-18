import { useLanguage } from "@/hooks/use-language";
import { cn } from "@/lib/utils";

interface FiltersButtonProps {
  open: boolean;
  /** How many filters are applied; shown as a badge. */
  count: number;
  /** The id of the panel this button opens. */
  controls: string;
  onClick: () => void;
}

/** The round "Filters" button beside the search bar; it fills with the accent colour while the panel is open or a filter is applied. */
export function FiltersButton({
  open,
  count,
  controls,
  onClick,
}: FiltersButtonProps) {
  const { t } = useLanguage();
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={controls}
      aria-label={
        count > 0
          ? t("filters.buttonWithCount", { count })
          : t("filters.button")
      }
      onClick={onClick}
      className={cn(
        "relative flex size-[58px] shrink-0 items-center justify-center gap-2 rounded-full border text-sm font-medium transition-colors duration-300 ease-fluid focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto sm:px-5",
        open || count > 0
          ? "border-transparent bg-accent text-accent-foreground hover:bg-tint"
          : "border-line bg-muted text-foreground hover:bg-card",
      )}
    >
      <svg
        viewBox="0 0 18 18"
        fill="none"
        className="size-[18px] shrink-0"
        aria-hidden
      >
        <path
          d="M2.5 4.5h13M5.5 9h7M7.5 13.5h3"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
      <span className="hidden sm:inline">{t("filters.button")}</span>
      {count > 0 && (
        <span className="pointer-events-none absolute -right-1 -top-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold leading-none text-primary-foreground ring-2 ring-background">
          {count}
        </span>
      )}
    </button>
  );
}
