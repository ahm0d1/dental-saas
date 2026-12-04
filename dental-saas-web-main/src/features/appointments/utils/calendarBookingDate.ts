import { endOfWeek, startOfWeek } from "@/lib/dateUtils";

/**
 * Default appointment date when opening the booking modal without a slot click:
 * today at 10:00 if today falls in the visible week, otherwise the calendar anchor at 10:00.
 */
export function getDefaultBookingDateTime(calendarAnchor: Date): Date {
  const weekStart = startOfWeek(calendarAnchor);
  const weekEnd = endOfWeek(calendarAnchor);
  const now = new Date();
  const todayAtTen = new Date(now);
  todayAtTen.setHours(10, 0, 0, 0);

  if (todayAtTen >= weekStart && todayAtTen <= weekEnd) {
    return todayAtTen;
  }

  const fallback = new Date(calendarAnchor);
  fallback.setHours(10, 0, 0, 0);
  return fallback;
}
