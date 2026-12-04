/** Lowercase day names accepted by GET /doctors?day= and staff `working_days`. */
export const BACKEND_WORKING_DAY_NAMES = [
  "saturday",
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
] as const;

export type BackendWorkingDayName = (typeof BACKEND_WORKING_DAY_NAMES)[number];

const JS_DAY_TO_BACKEND: Record<number, BackendWorkingDayName> = {
  0: "sunday",
  1: "monday",
  2: "tuesday",
  3: "wednesday",
  4: "thursday",
  5: "friday",
  6: "saturday",
};

/** Map a local calendar date to the backend working-day string (saturday..friday). */
export function dateToWorkingDayName(date: Date): BackendWorkingDayName {
  return JS_DAY_TO_BACKEND[date.getDay()];
}

/** Derive working-day name from a local calendar date string (YYYY-MM-DD). */
export function dateStringToWorkingDayName(date: string): BackendWorkingDayName | null {
  const parts = date.split("-").map((p) => Number.parseInt(p, 10));
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return null;
  }
  return dateToWorkingDayName(new Date(parts[0], parts[1] - 1, parts[2]));
}

/** Derive working-day name from a `datetime-local` value (YYYY-MM-DDTHH:mm) in local time. */
export function datetimeLocalToWorkingDayName(
  value: string
): BackendWorkingDayName | null {
  if (!value.trim()) {
    return null;
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return dateToWorkingDayName(parsed);
}
