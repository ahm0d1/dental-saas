export const CLINIC_THEME_IDS = [
  "clinic-blue",
  "mint-clinic",
  "royal-care",
  "rose-dental",
  "sunset-coral",
  "ocean-breeze",
  "lavender-care",
  "teal-sapphire",
  "warm-peach",
] as const;

export type ClinicThemeId = (typeof CLINIC_THEME_IDS)[number];

export function isClinicThemeId(value: unknown): value is ClinicThemeId {
  return typeof value === "string" && (CLINIC_THEME_IDS as readonly string[]).includes(value);
}
