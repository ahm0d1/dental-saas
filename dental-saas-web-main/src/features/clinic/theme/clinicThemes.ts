import { ClinicThemeId, isClinicThemeId } from "@/types/clinicTheme";
import { contrast, hslToHex, mix, rgbToHsl, withMinContrast } from "./color";

export interface ClinicThemeDefinition {
  id: ClinicThemeId;
  nameKey: string;
  defaultName: string;
  primary: string;
  secondary: string;
  accent: string;
}

export interface ClinicColorScale {
  25: string;
  50: string;
  100: string;
  200: string;
  300: string;
  400: string;
  500: string;
  600: string;
  700: string;
  800: string;
  900: string;
  950: string;
}

export interface ClinicAccentScale {
  25: string;
  50: string;
  100: string;
  200: string;
  300: string;
  400: string;
  500: string;
  600: string;
  700: string;
  800: string;
  900: string;
}

export interface ClinicThemeModeTokens {
  primary: string;
  primaryForeground: string;
  primaryHover: string;
  secondary: string;
  accent: string;
  background: string;
  surface: string;
  card: string;
  surfaceHover: string;
  muted: string;
  mutedForeground: string;
  foreground: string;
  textSecondary: string;
  border: string;
  sidebar: string;
  sidebarForeground: string;
  sidebarItem: string;
  sidebarMuted: string;
  sidebarHover: string;
  sidebarBorder: string;
  sidebarActive: string;
  sidebarActiveForeground: string;
  input: string;
  inputBorder: string;
  ring: string;
  hover: string;
  brand: ClinicColorScale;
  secondaryScale: ClinicColorScale;
  accentScale: ClinicAccentScale;
  gray: ClinicColorScale & { dark: string };
}

export interface ClinicThemePalette {
  id: ClinicThemeId;
  nameKey: string;
  defaultName: string;
  /** Exact swatch colors shown on the theme card. */
  swatch: { primary: string; secondary: string; accent: string };
  chart: string[];
  light: ClinicThemeModeTokens;
  dark: ClinicThemeModeTokens;
}

/**
 * Semantic colors stay fixed across every clinic theme.
 * Success is green, warning is amber, error is red, and info is blue.
 */
export const SEMANTIC_COLORS = {
  success: "#10b981",
  warning: "#f59e0b",
  error: "#ef4444",
  info: "#2563eb",
} as const;

/** Original website palette, applied through the built-in CSS tokens. */
export const DEFAULT_CLINIC_THEME_ID = "clinic-blue" as const satisfies ClinicThemeId;

export const CLINIC_THEMES: readonly ClinicThemeDefinition[] = [
  {
    id: "clinic-blue",
    nameKey: "dashboard.theme.classic",
    defaultName: "Clinic Blue",
    primary: "#425B9A",
    secondary: "#76C0EC",
    accent: "#FF95A5",
  },
  {
    id: "mint-clinic",
    nameKey: "dashboard.theme.mint",
    defaultName: "Mint Clinic",
    primary: "#059669",
    secondary: "#0D9488",
    accent: "#2DD4BF",
  },
  {
    id: "royal-care",
    nameKey: "dashboard.theme.royal",
    defaultName: "Royal Care",
    primary: "#4F46E5",
    secondary: "#7C3AED",
    accent: "#A78BFA",
  },
  {
    id: "rose-dental",
    nameKey: "dashboard.theme.rose",
    defaultName: "Rose Dental",
    primary: "#E11D48",
    secondary: "#DB2777",
    accent: "#E879F9",
  },
  {
    id: "sunset-coral",
    nameKey: "dashboard.theme.sunset",
    defaultName: "Sunset Coral",
    primary: "#EA580C",
    secondary: "#E11D48",
    accent: "#F59E0B",
  },
  {
    id: "ocean-breeze",
    nameKey: "dashboard.theme.ocean",
    defaultName: "Ocean Breeze",
    primary: "#2563EB",
    secondary: "#0891B2",
    accent: "#38BDF8",
  },
  {
    id: "lavender-care",
    nameKey: "dashboard.theme.lavender",
    defaultName: "Lavender Care",
    primary: "#7E22CE",
    secondary: "#DB2777",
    accent: "#C084FC",
  },
  {
    id: "teal-sapphire",
    nameKey: "dashboard.theme.teal",
    defaultName: "Teal Sapphire",
    primary: "#0F766E",
    secondary: "#0369A1",
    accent: "#22D3EE",
  },
  {
    id: "warm-peach",
    nameKey: "dashboard.theme.peach",
    defaultName: "Warm Peach",
    primary: "#C2410C",
    secondary: "#BE123C",
    accent: "#F97316",
  },
] as const;

const paletteCache = new Map<ClinicThemeId, ClinicThemePalette>();

export function parseClinicThemeId(value: unknown): ClinicThemeId | null {
  return isClinicThemeId(value) ? value : null;
}

export function getClinicTheme(id: ClinicThemeId): ClinicThemePalette {
  const cached = paletteCache.get(id);
  if (cached) return cached;

  const definition = CLINIC_THEMES.find((theme) => theme.id === id);
  if (!definition) {
    throw new Error(`Unknown clinic theme: ${id}`);
  }

  const palette = buildClinicThemePalette(definition);
  paletteCache.set(id, palette);
  return palette;
}

function tone(hue: number, saturation: number, lightness: number): string {
  return hslToHex(hue, saturation, lightness);
}

/** Dark sidebar chrome. Same values in light and dark mode. Clinic blue uses the tuned hexes. */
function buildSidebarChrome(id: ClinicThemeId, hue: number): {
  sidebar: string;
  foreground: string;
  item: string;
  muted: string;
  hover: string;
  border: string;
} {
  if (id === "clinic-blue") {
    return {
      sidebar: "#1F2A44",
      foreground: "#FFFFFF",
      item: "#E3E8F2",
      muted: "#A9B3C9",
      hover: "#2A3757",
      border: "#2E3B5C",
    };
  }

  return {
    sidebar: tone(hue, 0.32, 0.175),
    foreground: "#FFFFFF",
    item: tone(hue, 0.12, 0.93),
    muted: tone(hue, 0.12, 0.7),
    hover: tone(hue, 0.28, 0.22),
    border: tone(hue, 0.3, 0.25),
  };
}

function buildBrandScale(primary: string): ClinicColorScale {
  const button = withMinContrast(primary, "#ffffff", 4.5);
  return {
    25: mix(primary, "#ffffff", 0.96),
    50: mix(primary, "#ffffff", 0.92),
    100: mix(primary, "#ffffff", 0.84),
    200: mix(primary, "#ffffff", 0.68),
    300: mix(primary, "#ffffff", 0.48),
    400: mix(primary, "#ffffff", 0.24),
    500: button,
    600: withMinContrast(mix(button, "#000000", 0.14), "#ffffff", 4.5),
    700: withMinContrast(mix(button, "#000000", 0.3), "#ffffff", 5.5),
    800: mix(button, "#000000", 0.46),
    900: mix(button, "#000000", 0.62),
    950: mix(button, "#000000", 0.76),
  };
}

function buildSecondaryScale(secondary: string): ClinicColorScale {
  return {
    25: mix(secondary, "#ffffff", 0.95),
    50: mix(secondary, "#ffffff", 0.9),
    100: mix(secondary, "#ffffff", 0.78),
    200: mix(secondary, "#ffffff", 0.6),
    300: mix(secondary, "#ffffff", 0.38),
    400: mix(secondary, "#ffffff", 0.16),
    500: secondary,
    600: withMinContrast(mix(secondary, "#000000", 0.16), "#ffffff", 4.5),
    700: withMinContrast(mix(secondary, "#000000", 0.34), "#ffffff", 5.5),
    800: mix(secondary, "#000000", 0.5),
    900: mix(secondary, "#000000", 0.64),
    950: mix(secondary, "#000000", 0.78),
  };
}

function buildAccentScale(accent: string): ClinicAccentScale {
  const solid = withMinContrast(accent, "#ffffff", 4.5);
  const text = withMinContrast(mix(accent, "#000000", 0.42), "#ffffff", 5.5);
  return {
    25: mix(accent, "#ffffff", 0.96),
    50: mix(accent, "#ffffff", 0.9),
    100: mix(accent, "#ffffff", 0.8),
    200: mix(accent, "#ffffff", 0.64),
    300: mix(accent, "#ffffff", 0.4),
    400: mix(accent, "#ffffff", 0.18),
    500: solid,
    600: mix(solid, "#000000", 0.12),
    700: text,
    800: mix(text, "#000000", 0.18),
    900: mix(text, "#000000", 0.36),
  };
}

function buildClinicThemePalette(definition: ClinicThemeDefinition): ClinicThemePalette {
  const hue = rgbToHsl(definition.primary).h;
  const brand = buildBrandScale(definition.primary);
  const secondaryScale = buildSecondaryScale(definition.secondary);
  const accentScale = buildAccentScale(definition.accent);

  const gray: ClinicColorScale & { dark: string } = {
    25: tone(hue, 0.2, 0.975),
    50: tone(hue, 0.16, 0.955),
    100: tone(hue, 0.14, 0.93),
    200: tone(hue, 0.12, 0.89),
    300: tone(hue, 0.08, 0.8),
    400: tone(hue, 0.07, 0.64),
    500: tone(hue, 0.08, 0.42),
    600: tone(hue, 0.1, 0.37),
    700: tone(hue, 0.12, 0.3),
    800: tone(hue, 0.16, 0.22),
    900: tone(hue, 0.18, 0.15),
    950: tone(hue, 0.2, 0.1),
    dark: tone(hue, 0.2, 0.12),
  };

  const darkBackground = tone(hue, 0.22, 0.1);
  const darkSurface = tone(hue, 0.18, 0.15);
  const darkGray950 = tone(hue, 0.24, 0.08);
  const darkBorder = tone(hue, 0.12, 0.28);
  const sidebarChrome = buildSidebarChrome(definition.id, hue);
  const onDarkBrand = withMinContrast(mix(definition.primary, "#ffffff", 0.45), darkBackground, 4.5);
  const onDarkBrandSoft = withMinContrast(mix(definition.primary, "#ffffff", 0.58), darkBackground, 4.5);
  const onDarkSecondary = withMinContrast(definition.secondary, darkBackground, 4.5);
  const onDarkAccent = withMinContrast(mix(definition.accent, "#ffffff", 0.2), darkBackground, 4.5);

  const light: ClinicThemeModeTokens = {
    primary: brand[500],
    primaryForeground: "#ffffff",
    primaryHover: brand[600],
    secondary: definition.secondary,
    accent: accentScale[500],
    background: gray[25],
    surface: mix(definition.primary, "#ffffff", 0.985),
    card: "#ffffff",
    surfaceHover: gray[50],
    muted: gray[100],
    mutedForeground: gray[500],
    foreground: gray[900],
    textSecondary: gray[500],
    border: gray[200],
    sidebar: sidebarChrome.sidebar,
    sidebarForeground: sidebarChrome.foreground,
    sidebarItem: sidebarChrome.item,
    sidebarMuted: sidebarChrome.muted,
    sidebarHover: sidebarChrome.hover,
    sidebarBorder: sidebarChrome.border,
    sidebarActive: withMinContrast(brand[500], "#ffffff", 4.5),
    sidebarActiveForeground: "#ffffff",
    input: "#ffffff",
    inputBorder: gray[200],
    ring: brand[500],
    hover: gray[50],
    brand,
    secondaryScale,
    accentScale,
    gray,
  };

  const darkBrand: ClinicColorScale = {
    ...brand,
    300: onDarkBrandSoft,
    400: onDarkBrand,
  };
  const darkSecondary: ClinicColorScale = {
    ...secondaryScale,
    300: onDarkSecondary,
  };
  const darkAccent: ClinicAccentScale = {
    ...accentScale,
    300: withMinContrast(mix(definition.accent, "#ffffff", 0.35), darkBackground, 4.5),
    400: onDarkAccent,
  };
  const darkGray: ClinicColorScale & { dark: string } = {
    ...gray,
    800: darkSurface,
    900: darkBackground,
    950: darkGray950,
    dark: darkBackground,
  };

  const dark: ClinicThemeModeTokens = {
    primary: brand[500],
    primaryForeground: "#ffffff",
    primaryHover: brand[600],
    secondary: definition.secondary,
    accent: accentScale[500],
    background: darkBackground,
    surface: darkSurface,
    card: darkSurface,
    surfaceHover: mix(darkSurface, "#ffffff", 0.08),
    muted: tone(hue, 0.1, 0.22),
    mutedForeground: gray[300],
    foreground: tone(hue, 0.12, 0.96),
    textSecondary: gray[300],
    border: darkBorder,
    sidebar: sidebarChrome.sidebar,
    sidebarForeground: sidebarChrome.foreground,
    sidebarItem: sidebarChrome.item,
    sidebarMuted: sidebarChrome.muted,
    sidebarHover: sidebarChrome.hover,
    sidebarBorder: sidebarChrome.border,
    sidebarActive: withMinContrast(brand[500], "#ffffff", 4.5),
    sidebarActiveForeground: "#ffffff",
    input: darkBackground,
    inputBorder: darkBorder,
    ring: onDarkBrand,
    hover: mix(darkSurface, "#ffffff", 0.1),
    brand: darkBrand,
    secondaryScale: darkSecondary,
    accentScale: darkAccent,
    gray: darkGray,
  };

  return {
    id: definition.id,
    nameKey: definition.nameKey,
    defaultName: definition.defaultName,
    swatch: {
      primary: definition.primary,
      secondary: definition.secondary,
      accent: definition.accent,
    },
    chart: [
      definition.primary,
      definition.secondary,
      definition.accent,
      mix(definition.primary, "#ffffff", 0.32),
      mix(definition.secondary, "#000000", 0.18),
      SEMANTIC_COLORS.success,
      SEMANTIC_COLORS.warning,
      SEMANTIC_COLORS.info,
    ],
    light,
    dark,
  };
}

export function auditClinicThemes(): string[] {
  const issues: string[] = [];

  for (const definition of CLINIC_THEMES) {
    const palette = getClinicTheme(definition.id);
    const { light, dark } = palette;
    const checks: Array<[string, string, string, number]> = [
      ["light brand-500 on white text", "#ffffff", light.brand[500], 4.5],
      ["light brand-600 on white text", "#ffffff", light.brand[600], 4.5],
      ["light accent-500 on white text", "#ffffff", light.accentScale[500], 4.5],
      ["light brand-600 text on white", light.brand[600], "#ffffff", 4.5],
      ["light brand-700 text on brand-50", light.brand[700], light.brand[50], 4.5],
      ["light brand-600 text on secondary-50", light.brand[600], light.secondaryScale[50], 4.5],
      ["light foreground on background", light.foreground, light.background, 7],
      ["light gray-500 on surface", light.gray[500], light.surface, 4.5],
      ["dark white text on background", "#ffffff", dark.background, 7],
      ["dark brand-300 text on background", dark.brand[300], dark.background, 4.5],
      ["dark brand-400 text on background", dark.brand[400], dark.background, 4.5],
      ["dark secondary-300 text on background", dark.secondaryScale[300], dark.background, 4.5],
      ["dark accent-400 text on background", dark.accentScale[400], dark.background, 4.5],
      ["dark gray-300 text on background", light.gray[300], dark.background, 4.5],
      ["dark gray-400 text on background", light.gray[400], dark.background, 4.5],
    ];

    for (const [label, foreground, background, minimum] of checks) {
      const ratio = contrast(foreground, background);
      if (ratio < minimum) {
        issues.push(
          `${definition.id} ${label}: ${ratio.toFixed(2)} < ${minimum} (${foreground} on ${background})`,
        );
      }
    }
  }

  return issues;
}
