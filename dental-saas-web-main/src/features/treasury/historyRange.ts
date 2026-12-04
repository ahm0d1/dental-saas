/** Inclusive span the history endpoint accepts. A calendar month always fits. */
export const MAX_HISTORY_DAYS = 93;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const YEAR_MONTH = /^(\d{4})-(\d{2})$/;

export function defaultMonth(today: string): string {
  return today.slice(0, 7);
}

/** First and last calendar day of YYYY-MM. Null when the month is not real. */
export function monthRange(yearMonth: string): { from: string; to: string } | null {
  const match = YEAR_MONTH.exec(yearMonth);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, "0");
  return {
    from: `${match[1]}-${mm}-01`,
    to: `${match[1]}-${mm}-${String(last).padStart(2, "0")}`,
  };
}

function utcDay(iso: string): number | null {
  const match = ISO_DATE.exec(iso);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return date.getTime();
}

/** `order` when from is after to or either date is not a real day. `length` when the inclusive span exceeds 93 days. */
export function validateCustomRange(from: string, to: string): "order" | "length" | null {
  const start = utcDay(from);
  const end = utcDay(to);
  if (start === null || end === null || start > end) return "order";
  const days = Math.round((end - start) / 86_400_000) + 1;
  if (days > MAX_HISTORY_DAYS) return "length";
  return null;
}
