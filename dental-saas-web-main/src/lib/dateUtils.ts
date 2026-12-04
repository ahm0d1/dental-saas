/** Clinic calendar week starts on Saturday (JS `Date#getDay()` value). */
export const CLINIC_WEEK_START_JS_DAY = 6;

/** Column index 0–6 for Saturday → Friday grids. */
export function weekDayColumnIndex(date: Date): number {
  return (date.getDay() + 1) % 7;
}

/** Saturday 00:00:00 local for the week containing `anchor`. */
export function startOfWeek(anchor: Date): Date {
  const d = new Date(anchor);
  const diffToSaturday = weekDayColumnIndex(d);
  d.setDate(d.getDate() - diffToSaturday);
  d.setHours(0, 0, 0, 0);
  return d;
}

/** Friday 23:59:59.999 local for the week containing `anchor`. */
export function endOfWeek(anchor: Date): Date {
  const saturday = startOfWeek(anchor);
  const friday = new Date(saturday);
  friday.setDate(saturday.getDate() + 6);
  friday.setHours(23, 59, 59, 999);
  return friday;
}

/** Seven local dates from Saturday through Friday for the week containing `anchor`. */
export function getWeekDates(anchor: Date): Date[] {
  const start = startOfWeek(anchor);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return d;
  });
}

/** Number of leading cells before the 1st in a Saturday-first month grid. */
export function monthGridLeadingDayCount(firstOfMonth: Date): number {
  return weekDayColumnIndex(firstOfMonth);
}

/** "14:30" -> "02:30 PM" / "02:30 م" (display only; the value stays HH:mm). */
export function formatTimeAmPm(time: string, isArabic: boolean): string {
  const [h, m] = time.split(":").map((p) => Number.parseInt(p, 10));
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(hour12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${h < 12 ? (isArabic ? "ص" : "AM") : (isArabic ? "م" : "PM")}`;
}
