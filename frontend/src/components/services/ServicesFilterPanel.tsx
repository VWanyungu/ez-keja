import { ANY } from "@/components/search/options";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useLanguage } from "@/hooks/use-language";
import { categoryName } from "@/lib/format";
import type { PublicServiceCategorySummary } from "@/types/building";
import type { Area } from "@/types/reference";

interface ServicesFilterPanelProps {
  areaId?: string;
  buildingId?: string;
  categoryId: string | null;
  areas: Area[];
  buildings: { id: string; name: string }[];
  categories: PublicServiceCategorySummary[];
  /** How many of the three are set. */
  count: number;
  /** Every change applies at once: "Done" only closes the panel. */
  onArea: (id: string | undefined) => void;
  onBuilding: (id: string) => void;
  onCategory: (id: string | null) => void;
  onReset: () => void;
  onDone: () => void;
}

const Field = ({
  label,
  value,
  onValueChange,
  children,
}: {
  label: string;
  value: string;
  onValueChange: (v: string) => void;
  children: React.ReactNode;
}) => (
  <div className="flex min-w-0 flex-col gap-2">
    <p className="text-sm font-medium text-muted-foreground">{label}</p>
    <div className="rounded-full bg-muted px-4 py-2.5">
      <Select value={value} onValueChange={onValueChange}>
        <SelectTrigger aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>{children}</SelectContent>
      </Select>
    </div>
  </div>
);

/** The services page's filters, laid out like the results page's FilterPanel: selects on a white card inside an accent tray, then what is applied and Done. */
export function ServicesFilterPanel({
  areaId,
  buildingId,
  categoryId,
  areas,
  buildings,
  categories,
  count,
  onArea,
  onBuilding,
  onCategory,
  onReset,
  onDone,
}: ServicesFilterPanelProps) {
  const { language, t } = useLanguage();
  return (
    <div className="flex flex-col gap-3 rounded-3xl bg-accent p-3">
      <div className="grid gap-6 rounded-3xl bg-card p-5 md:grid-cols-3 md:gap-0 md:[&>*:not(:first-child)]:border-l md:[&>*:not(:first-child)]:border-line md:[&>*:not(:first-child)]:pl-6 md:[&>*:not(:last-child)]:pr-6">
        <Field
          label={t("services.location")}
          value={areaId ?? ANY}
          onValueChange={(v) => onArea(v === ANY ? undefined : v)}
        >
          <SelectItem value={ANY}>{t("services.allAreas")}</SelectItem>
          {areas.map((a) => (
            <SelectItem key={a.id} value={a.id}>
              {a.name}
            </SelectItem>
          ))}
        </Field>
        <Field
          label={t("services.building")}
          value={buildings.some((b) => b.id === buildingId) ? buildingId! : ANY}
          onValueChange={onBuilding}
        >
          <SelectItem value={ANY}>{t("services.allBuildings")}</SelectItem>
          {buildings.map((b) => (
            <SelectItem key={b.id} value={b.id}>
              {b.name}
            </SelectItem>
          ))}
        </Field>
        <Field
          label={t("services.category")}
          value={
            categories.some((c) => c.id === categoryId) ? categoryId! : ANY
          }
          onValueChange={(v) => onCategory(v === ANY ? null : v)}
        >
          <SelectItem value={ANY}>{t("services.all")}</SelectItem>
          {categories.map((c) => (
            <SelectItem key={c.id} value={c.id}>
              {categoryName(c, language)}
            </SelectItem>
          ))}
        </Field>
      </div>

      <div className="flex items-center justify-between gap-4 px-3 pb-1 pt-0.5">
        <span className="text-sm text-muted-foreground">
          {count === 0
            ? t("filters.none")
            : count === 1
              ? t("filters.appliedOne")
              : t("filters.appliedMany", { count })}
        </span>
        <div className="flex items-center gap-2">
          {count > 0 && (
            <Button type="button" variant="ghost" onClick={onReset}>
              {t("services.reset")}
            </Button>
          )}
          <Button type="button" variant="outline" onClick={onDone}>
            {t("filters.done")}
          </Button>
        </div>
      </div>
    </div>
  );
}
