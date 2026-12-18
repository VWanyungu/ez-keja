import { useLanguage } from "@/hooks/use-language";
import { categoryName } from "@/lib/format";
import type { Area, SpaceCategory } from "@/types/reference";
import type { SearchFilters } from "@/types/search";
import { FilterPills, type FilterPill } from "./FilterPills";
import { formatKes } from "./options";

interface ActiveFiltersProps {
  values: SearchFilters;
  onChange: (next: SearchFilters) => void;
  areas: Area[];
  categories: SpaceCategory[];
}

export function ActiveFilters({
  values,
  onChange,
  areas,
  categories,
}: ActiveFiltersProps) {
  const { language, t } = useLanguage();
  const pills: FilterPill[] = [];
  const add = (key: keyof SearchFilters, label: string) =>
    pills.push({
      key,
      label,
      onRemove: () => onChange({ ...values, [key]: undefined }),
    });
  const area = areas.find((a) => a.id === values.areaId);
  const category = categories.find((c) => c.id === values.categoryId);
  if (area) add("areaId", area.name);
  if (category) add("categoryId", categoryName(category, language));
  if (values.maxRent)
    add("maxRent", t("active.under", { amount: formatKes(values.maxRent) }));
  if (values.management)
    add(
      "management",
      t(values.management === "agent" ? "active.agents" : "active.landlords"),
    );
  if (values.verifiedOnly) add("verifiedOnly", t("more.verified"));

  return <FilterPills pills={pills} />;
}
