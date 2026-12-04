/** Local calendar day boundaries as ISO strings for GET /appointments date_from & date_to. */
export function localDayRangeIso(date: string): { date_from: string; date_to: string } {
  const parts = date.split("-").map((p) => Number.parseInt(p, 10));
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    throw new Error(`Invalid date string: ${date}`);
  }
  const [year, month, day] = parts;
  const start = new Date(year, month - 1, day, 0, 0, 0, 0);
  const end = new Date(year, month - 1, day, 23, 59, 59, 999);
  return { date_from: start.toISOString(), date_to: end.toISOString() };
}

export function todayLocalDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function splitIsoToLocalDateAndTime(iso: string): { date: string; time: string } | null {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, "0");
  const d = String(parsed.getDate()).padStart(2, "0");
  const hh = String(parsed.getHours()).padStart(2, "0");
  const mm = String(parsed.getMinutes()).padStart(2, "0");
  return { date: `${y}-${m}-${d}`, time: `${hh}:${mm}` };
}

export function buildScheduledAtIso(date: string, time: string): string {
  const parts = date.split("-").map((p) => Number.parseInt(p, 10));
  const [hh, mm] = time.split(":").map((p) => Number.parseInt(p, 10));
  const local = new Date(parts[0], parts[1] - 1, parts[2], hh, mm, 0, 0);
  return local.toISOString();
}
