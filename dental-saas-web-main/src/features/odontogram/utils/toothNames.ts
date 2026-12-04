import { isPrimaryTooth } from "./dentition";

export type ToothNameLocale = "en" | "ar";

const EN_QUADRANT: Record<string, string> = {
  "1": "Upper Right",
  "2": "Upper Left",
  "3": "Lower Left",
  "4": "Lower Right",
  "5": "Upper Right",
  "6": "Upper Left",
  "7": "Lower Left",
  "8": "Lower Right",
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

/** Primary teeth have no premolars. Positions 4 and 5 are molars. */
const EN_PRIMARY_TYPE: Record<string, string> = {
  "1": "Central Incisor",
  "2": "Lateral Incisor",
  "3": "Canine (Cuspid)",
  "4": "First Molar",
  "5": "Second Molar",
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

/** Masculine nouns, so the primary adjective is اللبني. */
const AR_PRIMARY_TYPE: Record<string, string> = {
  "1": "القاطع المركزي",
  "2": "القاطع الجانبي",
  "3": "الناب",
  "4": "الضرس الأول",
  "5": "الضرس الثاني",
};

function asLocale(locale?: string): ToothNameLocale {
  return locale === "ar" ? "ar" : "en";
}

function arabicLocation(quad: string, position: string): string | null {
  const primary = quad === "5" || quad === "6" || quad === "7" || quad === "8";
  const typeName = primary ? AR_PRIMARY_TYPE[position] : AR_TYPE[position];
  const knownQuad = primary || quad === "1" || quad === "2" || quad === "3" || quad === "4";
  if (!typeName || !knownQuad) return null;

  const feminine = !primary && (position === "6" || position === "7" || position === "8");
  const upper = quad === "1" || quad === "2" || quad === "5" || quad === "6";
  const right = quad === "1" || quad === "4" || quad === "5" || quad === "8";
  const arch = upper ? (feminine ? "العلوية" : "العلوي") : feminine ? "السفلية" : "السفلي";
  const side = right ? (feminine ? "اليمنى" : "الأيمن") : feminine ? "اليسرى" : "الأيسر";
  const wisdom = !primary && position === "8" ? " (ضرس العقل)" : "";
  const dentition = primary ? " اللبني" : "";
  return `${typeName}${dentition} ${arch} ${side}${wisdom}`;
}

function unknownToothLabel(numStr: string, locale: ToothNameLocale): string {
  if (locale === "ar") {
    return isPrimaryTooth(numStr) ? `سن ${numStr} اللبنية` : `سن ${numStr}`;
  }
  return `Tooth #${numStr}`;
}

/**
 * Returns full anatomical name for dental chart tooth numbers (FDI 11-48 and primary 51-85).
 */
export function getToothAnatomicalName(toothNumber: string | number, locale?: string): string {
  const numStr = String(toothNumber).trim();
  const language = asLocale(locale);
  if (!numStr) return language === "ar" ? "سن" : "Tooth";

  const location = getToothLocationName(toothNumber, locale);
  if (location === unknownToothLabel(numStr, language)) return location;

  if (language === "ar") {
    return `سن ${getListedToothNumber(toothNumber)} — ${location}`;
  }
  return `Tooth #${numStr} — ${location}`;
}

/** "Upper Left First Molar" without the number prefix. Primary names start with "Primary". */
export function getToothLocationName(toothNumber: string | number, locale?: string): string {
  const numStr = String(toothNumber).trim();
  const quad = numStr.charAt(0);
  const position = numStr.charAt(1);
  const language = asLocale(locale);
  const primary = isPrimaryTooth(numStr);

  if (language === "ar") {
    return arabicLocation(quad, position) ?? unknownToothLabel(numStr, "ar");
  }

  const quadName = EN_QUADRANT[quad];
  const typeName = primary ? EN_PRIMARY_TYPE[position] : EN_TYPE[position];
  if (quadName && typeName) return primary ? `Primary ${quadName} ${typeName}` : `${quadName} ${typeName}`;
  return unknownToothLabel(numStr, "en");
}

const CODE_QUADRANT: Record<string, string> = {
  "1": "UR",
  "2": "UL",
  "3": "LL",
  "4": "LR",
  "5": "UR",
  "6": "UL",
  "7": "LL",
  "8": "LR",
};

/**
 * Short Palmer-style code used everywhere a tooth is listed, in both languages:
 * 16 -> "UR6", 38 -> "LL8". Primary teeth use the same form (54 -> "UR4"); the chart tab tells them apart.
 * An unrecognized number is returned as is.
 */
export function getToothCode(toothNumber: string | number): string {
  const numStr = String(toothNumber).trim();
  const quadrant = CODE_QUADRANT[numStr.charAt(0)];
  const position = numStr.charAt(1);
  if (!quadrant || numStr.length !== 2) return numStr;
  const lastPosition = isPrimaryTooth(numStr) ? "5" : "8";
  return position >= "1" && position <= lastPosition ? `${quadrant}${position}` : numStr;
}

/**
 * Chart label within one quadrant: 1 (central, beside the midline) through 8 (wisdom).
 * FDI 11 and 21 both display as 1; 18 and 28 both display as 8. Primary 51 displays as 1.
 */
export function getChartToothNumber(toothNumber: string | number): string {
  const position = String(toothNumber).trim().charAt(1);
  if (position >= "1" && position <= "8") return position;
  return String(toothNumber).trim();
}

/** Marks a primary tooth in lists that can mix both dentitions: 54 -> "UR4p", 14 -> "UR4". */
const PRIMARY_MARK = "p";

/** Label shown in lists: the short code ("UR6"), with the primary mark on primary teeth ("UR4p"). */
export function getListedToothNumber(toothNumber: string | number): string {
  const code = getToothCode(toothNumber);
  const numStr = String(toothNumber).trim();
  return isPrimaryTooth(numStr) && code !== numStr ? `${code}${PRIMARY_MARK}` : code;
}

/**
 * Tooth label in lists, cards and prints: the short code, the same in Arabic and English.
 * The full name stays available from getToothLocationName (tooltips, search, screen readers).
 */
export function formatChartToothLabel(toothNumber: string | number): string {
  return getListedToothNumber(toothNumber);
}
