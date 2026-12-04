"use client";

import { ClinicThemeId } from "@/types/clinicTheme";
import { DEFAULT_CLINIC_THEME_ID, getClinicTheme } from "./clinicThemes";
import { useClinicTheme } from "./ClinicThemeProvider";

export function useClinicChartColors(): { themeId: ClinicThemeId | "default"; colors: string[] | null } {
  const { themeId } = useClinicTheme();
  if (!themeId || themeId === DEFAULT_CLINIC_THEME_ID) {
    return { themeId: "default", colors: null };
  }

  return {
    themeId,
    colors: getClinicTheme(themeId).chart,
  };
}
