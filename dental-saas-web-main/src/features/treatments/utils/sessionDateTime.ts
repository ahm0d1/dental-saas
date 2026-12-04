/** Local calendar date as YYYY-MM-DD. */
export function localDateYmd(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Session API datetime: today → current instant (ISO); other days → 09:00 local.
 */
export function sessionDateTimeIso(dateYmd: string): string {
  if (!dateYmd) return new Date().toISOString();
  if (dateYmd === localDateYmd()) {
    return new Date().toISOString();
  }
  const [y, m, d] = dateYmd.split("-").map(Number);
  const atNine = new Date(y, m - 1, d, 9, 0, 0, 0);
  return atNine.toISOString();
}
