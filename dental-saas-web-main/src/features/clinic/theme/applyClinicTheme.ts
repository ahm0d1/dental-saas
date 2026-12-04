import { ClinicThemeId } from "@/types/clinicTheme";
import { ClinicAccentScale, ClinicColorScale, ClinicThemeModeTokens, DEFAULT_CLINIC_THEME_ID, getClinicTheme } from "./clinicThemes";
import { rgba } from "./color";

const STYLE_ID = "clinic-theme-tokens";

function scaleVars(name: string, scale: ClinicColorScale | ClinicAccentScale): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [step, value] of Object.entries(scale)) {
    vars[`--color-${name}-${step}`] = value;
  }
  return vars;
}

export function themeTokensToCssVars(tokens: ClinicThemeModeTokens): Record<string, string> {
  return {
    ...scaleVars("brand", tokens.brand),
    ...scaleVars("blue-light", tokens.secondaryScale),
    ...scaleVars("accent", tokens.accentScale),
    ...scaleVars("gray", tokens.gray),
    "--color-gray-dark": tokens.gray.dark,
    "--color-primary": tokens.primary,
    "--color-primary-hover": tokens.primaryHover,
    "--color-secondary": tokens.secondary,
    "--color-accent": tokens.accent,
    "--color-background": tokens.background,
    "--color-surface": tokens.surface,
    "--color-surface-hover": tokens.surfaceHover,
    "--color-border": tokens.border,
    "--color-muted": tokens.muted,
    "--color-text-secondary": tokens.textSecondary,
    "--color-table-row-hover": tokens.hover,
    "--color-table-row-selected": tokens.sidebarActive,
    "--clinic-primary": tokens.primary,
    "--clinic-primary-foreground": tokens.primaryForeground,
    "--clinic-secondary": tokens.secondary,
    "--clinic-accent": tokens.accent,
    "--clinic-background": tokens.background,
    "--clinic-surface": tokens.surface,
    "--clinic-card": tokens.card,
    "--clinic-muted": tokens.muted,
    "--clinic-muted-foreground": tokens.mutedForeground,
    "--clinic-foreground": tokens.foreground,
    "--clinic-border": tokens.border,
    "--clinic-sidebar": tokens.sidebar,
    "--clinic-sidebar-foreground": tokens.sidebarForeground,
    "--clinic-sidebar-item": tokens.sidebarItem,
    "--clinic-sidebar-muted": tokens.sidebarMuted,
    "--clinic-sidebar-hover": tokens.sidebarHover,
    "--clinic-sidebar-border": tokens.sidebarBorder,
    "--clinic-sidebar-active": tokens.sidebarActive,
    "--clinic-sidebar-active-foreground": tokens.sidebarActiveForeground,
    "--clinic-input": tokens.input,
    "--clinic-input-border": tokens.inputBorder,
    "--clinic-ring": tokens.ring,
    "--clinic-hover": tokens.hover,
    "--shadow-focus-ring": `0px 0px 0px 4px ${rgba(tokens.ring, 0.45)}`,
    "--shadow-datepicker": `-5px 0 0 ${tokens.primaryHover}, 5px 0 0 ${tokens.primaryHover}`,
  };
}

function cssBlock(selector: string, vars: Record<string, string>): string {
  const body = Object.entries(vars)
    .map(([name, value]) => `  ${name}: ${value};`)
    .join("\n");
  return `${selector} {\n${body}\n}`;
}

export function buildClinicThemeCss(themeId: ClinicThemeId): string {
  const palette = getClinicTheme(themeId);
  const scope = `html[data-clinic-theme="${themeId}"]`;
  const chartVars = Object.fromEntries(
    palette.chart.map((color, index) => [`--clinic-chart-${index + 1}`, color]),
  );

  return [
    cssBlock(scope, { ...themeTokensToCssVars(palette.light), ...chartVars }),
    cssBlock(`${scope}.dark`, { ...themeTokensToCssVars(palette.dark), ...chartVars }),
  ].join("\n");
}

/** Apply a clinic palette immediately. Pass null to restore the built-in default palette. */
export function applyClinicTheme(themeId: ClinicThemeId | null): void {
  if (typeof document === "undefined") return;

  const root = document.documentElement;
  const existing = document.getElementById(STYLE_ID);

  if (!themeId || themeId === DEFAULT_CLINIC_THEME_ID) {
    root.removeAttribute("data-clinic-theme");
    existing?.remove();
    return;
  }

  root.setAttribute("data-clinic-theme", themeId);
  const style = existing instanceof HTMLStyleElement ? existing : document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = buildClinicThemeCss(themeId);
  if (!style.parentNode) {
    document.head.appendChild(style);
  }
}
