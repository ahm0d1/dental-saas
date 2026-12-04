export type Locale = "en" | "ar";

/** Intl tag: Arabic wording with Western digits, otherwise en-US. */
export function intlLocale(locale: Locale): string {
  return locale === "ar" ? "ar-EG-u-nu-latn" : "en-US";
}

/**
 * Format currency according to active locale.
 * Safely handles numbers, numeric strings, and null/undefined/invalid values.
 * Returns "—" for missing/invalid amounts, and formatted currency for valid numbers (including 0).
 *
 * Display policy: whole currency units only (default 0 fraction digits). Decimal inputs may be
 * rounded for display; this is intentional product behavior, not a formatter bug.
 */
export function formatCurrency(
  amount: number | string | null | undefined,
  locale: Locale = "en",
  currency: string = "EGP",
  options?: { maximumFractionDigits?: number; minimumFractionDigits?: number }
): string {
  if (amount === null || amount === undefined || amount === "") {
    return "—";
  }

  const numericAmount = typeof amount === "number" ? amount : parseFloat(amount);
  if (isNaN(numericAmount)) {
    return "—";
  }

  const maxDigits = options?.maximumFractionDigits ?? 0;
  const minDigits = options?.minimumFractionDigits ?? 0;

  try {
    return new Intl.NumberFormat(intlLocale(locale), {
      style: "currency",
      currency,
      maximumFractionDigits: maxDigits,
      minimumFractionDigits: minDigits,
    }).format(numericAmount);
  } catch {
    const plain = (maxDigits === 0 ? Math.round(numericAmount) : numericAmount).toLocaleString(
      intlLocale(locale),
      { maximumFractionDigits: maxDigits, minimumFractionDigits: minDigits }
    );
    return `${plain} ${currency}`;
  }
}

/**
 * Format dates cleanly for English / Arabic display.
 * Returns "—" if date is null, undefined, or invalid.
 */
export function formatDate(
  date: string | Date | null | undefined,
  locale: Locale = "en",
  options?: Intl.DateTimeFormatOptions
): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (isNaN(d.getTime())) return "—";

  const defaultOptions: Intl.DateTimeFormatOptions = options || {
    year: "numeric",
    month: "short",
    day: "numeric",
  };

  try {
    return new Intl.DateTimeFormat(intlLocale(locale), defaultOptions).format(d);
  } catch {
    return d.toLocaleDateString(intlLocale(locale));
  }
}

/**
 * Format date & time cleanly for appointments, transactions, and audit timestamps.
 * Returns "—" if date is null, undefined, or invalid.
 */
export function formatDateTime(
  date: string | Date | null | undefined,
  locale: Locale = "en",
  options?: Intl.DateTimeFormatOptions
): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (isNaN(d.getTime())) return "—";

  const defaultOptions: Intl.DateTimeFormatOptions = options || {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  };

  try {
    return new Intl.DateTimeFormat(intlLocale(locale), defaultOptions).format(d);
  } catch {
    return d.toLocaleString(intlLocale(locale));
  }
}

/**
 * Format time only (e.g. 09:30 AM / 09:30 ص)
 * Returns "—" if date is null, undefined, or invalid.
 */
export function formatTime(
  date: string | Date | null | undefined,
  locale: Locale = "en",
  options?: Intl.DateTimeFormatOptions
): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (isNaN(d.getTime())) return "—";

  const defaultOptions: Intl.DateTimeFormatOptions = options || {
    hour: "2-digit",
    minute: "2-digit",
  };

  try {
    return new Intl.DateTimeFormat(intlLocale(locale), defaultOptions).format(d);
  } catch {
    return d.toLocaleTimeString(intlLocale(locale));
  }
}

/**
 * Format numbers with grouping (Western digits in both locales, e.g. 1,000)
 */
export function formatNumber(
  value: number | string | null | undefined,
  locale: Locale = "en"
): string {
  if (value === null || value === undefined) return "0";
  const num = typeof value === "number" ? value : parseFloat(value);
  if (isNaN(num)) return "0";

  return new Intl.NumberFormat(intlLocale(locale)).format(num);
}

const FILE_SIZE_UNITS: Record<Locale, [string, string, string]> = {
  en: ["B", "KB", "MB"],
  ar: ["ب", "ك.ب", "م.ب"],
};

/**
 * Human-readable file size with locale-aware number grouping and unit labels.
 */
export function formatFileSize(bytes: number, locale: Locale = "en"): string {
  const nf = new Intl.NumberFormat(intlLocale(locale), {
    maximumFractionDigits: 1,
  });
  const [b, kb, mb] = FILE_SIZE_UNITS[locale];
  if (bytes < 1024) return `${nf.format(bytes)} ${b}`;
  if (bytes < 1024 * 1024) return `${nf.format(bytes / 1024)} ${kb}`;
  return `${nf.format(bytes / (1024 * 1024))} ${mb}`;
}
