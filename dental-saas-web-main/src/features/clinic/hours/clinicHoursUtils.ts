import { dateStringToWorkingDayName, dateToWorkingDayName } from "@/lib/workingDay";
import { WORKING_DAY_KEYS, type WorkingDayKey } from "@/features/staff/constants/workingDays";
import type { ClinicDayHours, ClinicWorkingHoursSchedule } from "./types";
import { DEFAULT_CLINIC_CLOSE, DEFAULT_CLINIC_OPEN } from "./defaults";

export function parseTimeToMinutes(time: string): number {
  const [h, m] = time.split(":").map((p) => Number.parseInt(p, 10));
  return h * 60 + (m || 0);
}

export function getDayHoursForDate(
  schedule: ClinicWorkingHoursSchedule,
  date: Date
): ClinicDayHours | null {
  const key = dateToWorkingDayName(date);
  return schedule[key] ?? null;
}

export function getDayHoursForDateString(
  schedule: ClinicWorkingHoursSchedule,
  date: string
): ClinicDayHours | null {
  const key = dateStringToWorkingDayName(date);
  if (!key) return null;
  return schedule[key] ?? null;
}

export function isClosedDay(schedule: ClinicWorkingHoursSchedule, date: Date): boolean {
  const day = getDayHoursForDate(schedule, date);
  return !day?.is_open;
}

export function slotFitsBeforeClosing(
  open: string,
  close: string,
  slotStartTime: string,
  durationMinutes: number
): boolean {
  const start = parseTimeToMinutes(slotStartTime);
  const end = start + Math.max(1, durationMinutes);
  const openMin = parseTimeToMinutes(open);
  const closeMin = parseTimeToMinutes(close);
  return start >= openMin && end <= closeMin;
}

export function boundsForDateString(
  schedule: ClinicWorkingHoursSchedule,
  date: string
): { open: string; close: string } | null {
  const day = getDayHoursForDateString(schedule, date);
  if (!day?.is_open) return null;
  return { open: day.open, close: day.close };
}

export interface VisibleHourRange {
  startHour: number;
  endHour: number;
}

function hourFromAppointment(appt: { scheduled_at: string; duration_minutes?: number }): {
  minH: number;
  maxH: number;
} {
  const d = new Date(appt.scheduled_at);
  const startH = d.getHours() + d.getMinutes() / 60;
  const durationHours = Math.max(0.25, (appt.duration_minutes || 30) / 60);
  const endH = startH + durationHours;
  return { minH: Math.floor(startH), maxH: Math.ceil(endH) };
}

/**
 * Visible timeline range: earliest open / latest close across dates, expanded for appointments.
 */
export function computeVisibleHourRange(
  schedule: ClinicWorkingHoursSchedule,
  dates: Date[],
  appointments: { scheduled_at: string; duration_minutes?: number }[] = []
): VisibleHourRange {
  let minMinutes: number | null = null;
  let maxMinutes: number | null = null;

  for (const date of dates) {
    const day = getDayHoursForDate(schedule, date);
    if (day?.is_open) {
      const open = parseTimeToMinutes(day.open);
      const close = parseTimeToMinutes(day.close);
      minMinutes = minMinutes === null ? open : Math.min(minMinutes, open);
      maxMinutes = maxMinutes === null ? close : Math.max(maxMinutes, close);
    }
  }

  if (minMinutes === null || maxMinutes === null) {
    minMinutes = parseTimeToMinutes(DEFAULT_CLINIC_OPEN);
    maxMinutes = parseTimeToMinutes(DEFAULT_CLINIC_CLOSE);
  }

  for (const appt of appointments) {
    if (!appt.scheduled_at) continue;
    const { minH, maxH } = hourFromAppointment(appt);
    minMinutes = Math.min(minMinutes, minH * 60);
    maxMinutes = Math.max(maxMinutes, maxH * 60);
  }

  const startHour = Math.max(0, Math.floor(minMinutes / 60));
  const endHour = Math.min(24, Math.ceil(maxMinutes / 60));

  return { startHour, endHour: Math.max(startHour, endHour) };
}

/** Whether an on-the-hour slot row can be used to start a booking. */
/** Copy one day's hours to all other days (local editor state). Source must be open. */
export function copyDayToAll(
  schedule: ClinicWorkingHoursSchedule,
  sourceDay: WorkingDayKey
): ClinicWorkingHoursSchedule {
  const source = schedule[sourceDay];
  const next = { ...schedule };
  for (const day of WORKING_DAY_KEYS) {
    if (day === sourceDay) continue;
    next[day] = { ...source };
  }
  return next;
}

export function isHourRowBookable(
  schedule: ClinicWorkingHoursSchedule,
  date: Date,
  hour: number
): boolean {
  const day = getDayHoursForDate(schedule, date);
  if (!day?.is_open) return false;

  const openMin = parseTimeToMinutes(day.open);
  const closeMin = parseTimeToMinutes(day.close);
  const rowStart = hour * 60;
  const rowEnd = (hour + 1) * 60;

  return rowEnd > openMin && rowStart < closeMin;
}
