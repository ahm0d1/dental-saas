export type ToothNameLocale = "en" | "ar";

const EN_QUADRANT: Record<string, string> = {
  "1": "Upper Right",
  "2": "Upper Left",
  "3": "Lower Left",
  "4": "Lower Right",
};

const EN_TYPE: Record<string, string> = {
  "1": "Central Incisor",
  "2": "Lateral Incisor",
  "3": "Canine (Cuspid)",
  "4": "First Premolar (Bicuspid)",
  "5": "Second Premolar (Bicuspid)",
  "6": "First Molar",
  "7": "Second Molar",
  "8": "Third Molar (Wisdom Tooth)",
};

const AR_TYPE: Record<string, string> = {
  "1": "القاطع المركزي",
  "2": "القاطع الجانبي",
  "3": "الناب",
  "4": "الضاحك الأول",
  "5": "الضاحك الثاني",
  "6": "الرحى الأولى",
  "7": "الرحى الثانية",
  "8": "الرحى الثالثة",
};

function asLocale(locale?: string): ToothNameLocale {
  return locale === "ar" ? "ar" : "en";
}

function arabicLocation(quad: string, position: string): string | null {
  const typeName = AR_TYPE[position];
  if (!typeName || !["1", "2", "3", "4"].includes(quad)) return null;

  const feminine = position === "6" || position === "7" || position === "8";
  const upper = quad === "1" || quad === "2";
  const right = quad === "1" || quad === "4";
  const arch = upper ? (feminine ? "العلوية" : "العلوي") : feminine ? "السفلية" : "السفلي";
  const side = right ? (feminine ? "اليمنى" : "الأيمن") : feminine ? "اليسرى" : "الأيسر";
  const wisdom = position === "8" ? " (ضرس العقل)" : "";
  return `${typeName} ${arch} ${side}${wisdom}`;
}

/**
 * Returns full anatomical name for dental chart tooth numbers (FDI 11-48).
 */
export function getToothAnatomicalName(toothNumber: string | number, locale?: string): string {
  const numStr = String(toothNumber).trim();
  if (!numStr) return asLocale(locale) === "ar" ? "سن" : "Tooth";

  const location = getToothLocationName(toothNumber, locale);
  if (location === `Tooth #${numStr}` || location === `سن ${numStr}`) return location;

  if (asLocale(locale) === "ar") {
    return `سن ${getChartToothNumber(toothNumber)} — ${location}`;
  }
  return `Tooth #${numStr} — ${location}`;
}

/** "Upper Left First Molar" without the number prefix. */
export function getToothLocationName(toothNumber: string | number, locale?: string): string {
  const numStr = String(toothNumber).trim();
  const quad = numStr.charAt(0);
  const position = numStr.charAt(1);

  if (asLocale(locale) === "ar") {
    return arabicLocation(quad, position) ?? `سن ${numStr}`;
  }

  const quadName = EN_QUADRANT[quad];
  const typeName = EN_TYPE[position];
  if (quadName && typeName) return `${quadName} ${typeName}`;
  return `Tooth #${numStr}`;
}

/**
 * Chart label within one quadrant: 1 (central, beside the midline) through 8 (wisdom).
 * FDI 11 and 21 both display as 1; 18 and 28 both display as 8.
 */
export function getChartToothNumber(toothNumber: string | number): string {
  const position = String(toothNumber).trim().charAt(1);
  if (position >= "1" && position <= "8") return position;
  return String(toothNumber).trim();
}

/** "#1 Upper Right Central Incisor" — chart number plus which of the four parts. */
export function formatChartToothLabel(toothNumber: string | number, locale?: string): string {
  const chart = getChartToothNumber(toothNumber);
  const location = getToothLocationName(toothNumber, locale);
  if (!location || location === `Tooth #${String(toothNumber).trim()}` || location === `سن ${String(toothNumber).trim()}`) {
    return `#${chart}`;
  }
  return `#${chart} ${location}`;
}
