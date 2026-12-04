import { Locale } from "@/lib/i18n/formatters";

export function pickLocalizedTreatmentName(
  item: { name_ar: string; name_en?: string | null },
  locale: Locale
): string {
  if (locale === "ar") {
    return item.name_ar?.trim() || item.name_en?.trim() || "—";
  }
  return item.name_en?.trim() || item.name_ar?.trim() || "—";
}
