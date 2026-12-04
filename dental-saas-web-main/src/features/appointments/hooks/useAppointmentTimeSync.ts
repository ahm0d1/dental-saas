"use client";

import { useEffect, useMemo } from "react";
import {
  BookedAppointmentInterval,
  firstAvailableSlotValue,
  generateSlots,
  isSlotValueAvailable,
  SlotHoursBounds,
} from "@/features/appointments/utils/slots";

export function useAppointmentTimeSync(
  date: string,
  time: string,
  setTime: (value: string) => void,
  durationMinutes: number,
  bookedAppointments: BookedAppointmentInterval[],
  extraSlotTime?: string | null,
  enabled = true,
  hoursBounds?: SlotHoursBounds | null
) {
  const slots = useMemo(
    () =>
      enabled && date
        ? generateSlots(
            date,
            bookedAppointments,
            durationMinutes,
            new Date(),
            extraSlotTime,
            hoursBounds
          )
        : [],
    [enabled, date, bookedAppointments, durationMinutes, extraSlotTime, hoursBounds]
  );

  useEffect(() => {
    if (!enabled || !date) {
      return;
    }
    if (!time) {
      const first = firstAvailableSlotValue(slots);
      if (first) {
        setTime(first);
      }
      return;
    }
    if (!isSlotValueAvailable(slots, time)) {
      const first = firstAvailableSlotValue(slots);
      setTime(first ?? "");
    }
  }, [enabled, date, durationMinutes, bookedAppointments, slots, time, setTime]);

  return slots;
}
