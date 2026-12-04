import {
  DEFAULT_CLINIC_CLOSE,
  DEFAULT_CLINIC_OPEN,
} from "@/features/clinic/hours/defaults";

export const CLINIC_OPEN = DEFAULT_CLINIC_OPEN;
export const CLINIC_CLOSE = DEFAULT_CLINIC_CLOSE;
export const SLOT_STEP_MINUTES = 15;

export interface SlotHoursBounds {
  open: string;
  close: string;
}

export interface BookedAppointmentInterval {
  scheduled_at: string;
  duration_minutes: number;
}

export interface TimeSlotOption {
  value: string;
  disabled: boolean;
}

function parseTimeToMinutes(time: string): number {
  const [h, m] = time.split(":").map((p) => Number.parseInt(p, 10));
  return h * 60 + m;
}

function minutesToTime(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function parseLocalDateTime(date: string, time: string): Date {
  const parts = date.split("-").map((p) => Number.parseInt(p, 10));
  const [hh, mm] = time.split(":").map((p) => Number.parseInt(p, 10));
  return new Date(parts[0], parts[1] - 1, parts[2], hh, mm, 0, 0);
}

function intervalsOverlap(
  startA: Date,
  endA: Date,
  startB: Date,
  endB: Date
): boolean {
  return startA.getTime() < endB.getTime() && endA.getTime() > startB.getTime();
}

function isSameLocalCalendarDay(dateStr: string, reference: Date): boolean {
  const parts = dateStr.split("-").map((p) => Number.parseInt(p, 10));
  const day = new Date(parts[0], parts[1] - 1, parts[2]);
  return (
    day.getFullYear() === reference.getFullYear() &&
    day.getMonth() === reference.getMonth() &&
    day.getDate() === reference.getDate()
  );
}

/**
 * @param extraSlotTime When set (edit mode), include this HH:mm even if off the step grid.
 */
export function generateSlots(
  date: string,
  bookedAppointments: BookedAppointmentInterval[],
  durationMinutes: number,
  now: Date,
  extraSlotTime?: string | null,
  hoursBounds?: SlotHoursBounds | null
): TimeSlotOption[] {
  if (hoursBounds === null) {
    return [];
  }

  const openMinutes = parseTimeToMinutes(hoursBounds?.open ?? CLINIC_OPEN);
  const closeMinutes = parseTimeToMinutes(hoursBounds?.close ?? CLINIC_CLOSE);
  const step = SLOT_STEP_MINUTES;
  const duration = Math.max(1, durationMinutes);

  const bookedRanges = bookedAppointments.map((appt) => {
    const start = new Date(appt.scheduled_at);
    const end = new Date(start.getTime() + appt.duration_minutes * 60_000);
    return { start, end };
  });

  const isToday = isSameLocalCalendarDay(date, now);
  const options: TimeSlotOption[] = [];
  const seen = new Set<string>();

  for (let slotStartMin = openMinutes; slotStartMin + duration <= closeMinutes; slotStartMin += step) {
    const value = minutesToTime(slotStartMin);
    seen.add(value);
    const slotStart = parseLocalDateTime(date, value);
    const slotEnd = new Date(slotStart.getTime() + duration * 60_000);

    let disabled = false;

    if (isToday && slotStart.getTime() < now.getTime()) {
      disabled = true;
    }

    if (!disabled) {
      for (const booked of bookedRanges) {
        if (intervalsOverlap(slotStart, slotEnd, booked.start, booked.end)) {
          disabled = true;
          break;
        }
      }
    }

    options.push({ value, disabled });
  }

  if (extraSlotTime && !seen.has(extraSlotTime)) {
    const slotStart = parseLocalDateTime(date, extraSlotTime);
    const slotEnd = new Date(slotStart.getTime() + duration * 60_000);
    let disabled = false;
    const extraStartMin = parseTimeToMinutes(extraSlotTime);
    if (extraStartMin + duration > closeMinutes) {
      disabled = true;
    }
    if (isToday && slotStart.getTime() < now.getTime()) {
      disabled = true;
    }
    if (!disabled) {
      for (const booked of bookedRanges) {
        if (intervalsOverlap(slotStart, slotEnd, booked.start, booked.end)) {
          disabled = true;
          break;
        }
      }
    }
    options.push({ value: extraSlotTime, disabled });
    options.sort((a, b) => parseTimeToMinutes(a.value) - parseTimeToMinutes(b.value));
  }

  return options;
}

/**
 * Free slots to show for a given duration. Booking still works on the 15-minute grid;
 * this only thins the list. In each run of consecutive free starts it shows the first
 * start, then the next start once the previous shown one would have ended, and the last
 * start (ends right before the next booking), so no free gap is lost.
 * `keep` (the selected time) is always shown when free.
 */
export function visibleSlots(
  slots: TimeSlotOption[],
  durationMinutes: number,
  keep?: string | null
): TimeSlotOption[] {
  const duration = Math.max(1, durationMinutes);
  const result: TimeSlotOption[] = [];
  let nextDue: number | null = null;

  slots.forEach((slot, i) => {
    if (slot.disabled) {
      nextDue = null;
      return;
    }
    const start = parseTimeToMinutes(slot.value);
    const onChain = nextDue === null || start >= nextDue;
    if (onChain) nextDue = start + duration;
    const lastOfRun = i === slots.length - 1 || slots[i + 1].disabled;
    if (onChain || lastOfRun || slot.value === keep) result.push(slot);
  });

  return result;
}

export function firstAvailableSlotValue(slots: TimeSlotOption[]): string | null {
  const free = slots.find((s) => !s.disabled);
  return free?.value ?? null;
}

export function isSlotValueAvailable(slots: TimeSlotOption[], time: string): boolean {
  const slot = slots.find((s) => s.value === time);
  return slot !== undefined && !slot.disabled;
}
