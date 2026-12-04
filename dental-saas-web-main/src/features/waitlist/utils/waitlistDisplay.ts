import { parseTimeToMinutes } from "@/features/clinic/hours/clinicHoursUtils";
import { formatCalendarDate } from "@/features/lab-works/utils/labWorkDates";
import { formatTimeAmPm } from "@/lib/dateUtils";
import { WaitlistEntry } from "../types";

type Translate = (key: string, fallback?: string) => string;

/** "2 Nov 2026", "2 Nov 2026 → 6 Nov 2026" or "From 2 Nov 2026". */
export function waitlistDatesLabel(entry: WaitlistEntry, locale: "en" | "ar", t: Translate): string {
  const from = formatCalendarDate(entry.date_from, locale);
  if (entry.date_to === null) {
    return t("waitlist.fromDate", "From {date}").replace("{date}", from);
  }
  if (entry.date_to === entry.date_from) return from;
  return `${from} → ${formatCalendarDate(entry.date_to, locale)}`;
}

/** "09:00 AM–03:00 PM", or "Any time" when the entry has no window. */
export function waitlistTimeLabel(entry: WaitlistEntry, locale: "en" | "ar", t: Translate): string {
  if (!entry.time_from || !entry.time_to) return t("waitlist.periodAny", "Any time");
  const isArabic = locale === "ar";
  return `${formatTimeAmPm(entry.time_from, isArabic)}–${formatTimeAmPm(entry.time_to, isArabic)}`;
}

/** Where to start the appointment inside a freed slot: the later of the slot start and the entry's window start. */
export function waitlistBookingStart(slotTime: string, entry: WaitlistEntry): string {
  if (!entry.time_from) return slotTime;
  return parseTimeToMinutes(entry.time_from) > parseTimeToMinutes(slotTime) ? entry.time_from : slotTime;
}
