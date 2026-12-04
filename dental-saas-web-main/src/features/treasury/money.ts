/**
 * Treasury amounts are integer piasters (1/100 of a currency unit).
 * Decimal strings are never passed to Number.
 */

const SIGNED_MONEY = /^-?\d{1,8}(\.\d{1,2})?$/;
const UNSIGNED_MONEY = /^\d{1,8}(\.\d{1,2})?$/;

function digitsToInt(digits: string): number {
  let value = 0;
  for (const char of digits) {
    value = value * 10 + (char.charCodeAt(0) - 48);
  }
  return value;
}

/** Parse a signed money string such as "-50.00" into integer piasters. */
export function parsePiasters(value: string): number | null {
  const trimmed = value.trim();
  if (!SIGNED_MONEY.test(trimmed)) return null;

  const negative = trimmed.startsWith("-");
  const unsigned = negative ? trimmed.slice(1) : trimmed;
  const [whole, fraction = ""] = unsigned.split(".");
  const piasters = digitsToInt(`${whole}${(fraction + "00").slice(0, 2)}`);
  return negative ? -piasters : piasters;
}

/** Format integer piasters as a two-decimal string. */
export function formatPiasters(piasters: number): string {
  const negative = piasters < 0;
  const absolute = negative ? -piasters : piasters;
  const whole = Math.trunc(absolute / 100);
  const fraction = absolute % 100;
  const text = `${String(whole)}.${String(fraction).padStart(2, "0")}`;
  return negative ? `-${text}` : text;
}

export function addMoney(left: string, right: string): string | null {
  const a = parsePiasters(left);
  const b = parsePiasters(right);
  if (a === null || b === null) return null;
  return formatPiasters(a + b);
}

export function sumMoney(values: readonly string[]): string | null {
  let total = 0;
  for (const value of values) {
    const parsed = parsePiasters(value);
    if (parsed === null) return null;
    total += parsed;
  }
  return formatPiasters(total);
}

export function subtractMoney(left: string, right: string): string | null {
  const a = parsePiasters(left);
  const b = parsePiasters(right);
  if (a === null || b === null) return null;
  return formatPiasters(a - b);
}

/** A missing or blank amount reads as zero so an older payload still renders. */
export function amountOrZero(value: string | null | undefined): string {
  if (value == null || value.trim() === "") return "0.00";
  return value;
}

export function moneySign(value: string | null | undefined): "negative" | "positive" | "zero" | "unknown" {
  if (!value) return "unknown";
  const piasters = parsePiasters(value);
  if (piasters === null) return "unknown";
  if (piasters < 0) return "negative";
  if (piasters > 0) return "positive";
  return "zero";
}

/**
 * Typed money. Commas are grouping marks. At most two decimals.
 * `minPiasters` is 1 for a movement (0.01) and 0 for a cash count.
 */
export function parseTreasuryAmount(raw: string, minPiasters = 0): number | null {
  const normalized = raw.trim().replace(/,/g, "");
  if (!UNSIGNED_MONEY.test(normalized)) return null;
  const piasters = parsePiasters(normalized);
  if (piasters === null || piasters < minPiasters) return null;
  return piasters;
}

const MAX_WHOLE_DIGITS = 8;

/**
 * What a money field keeps while typing: digits (Arabic-Indic digits become 0-9), one decimal
 * point (the Arabic decimal separator counts) and at most two decimals. Letters, signs, spaces
 * and grouping commas are dropped.
 */
export function sanitizeMoneyInput(raw: string): string {
  let result = "";
  let hasPoint = false;
  let wholeDigits = 0;
  let decimals = 0;

  for (const char of raw) {
    const code = char.charCodeAt(0);
    let digit: string | null = null;
    if (char >= "0" && char <= "9") digit = char;
    else if (code >= 0x0660 && code <= 0x0669) digit = String(code - 0x0660);
    else if (code >= 0x06f0 && code <= 0x06f9) digit = String(code - 0x06f0);

    if (digit !== null) {
      if (hasPoint) {
        if (decimals === 2) continue;
        decimals += 1;
      } else {
        if (wholeDigits === MAX_WHOLE_DIGITS) continue;
        wholeDigits += 1;
      }
      result += digit;
    } else if ((char === "." || char === "٫") && !hasPoint) {
      hasPoint = true;
      result += result === "" ? "0." : ".";
    }
  }

  return result;
}
