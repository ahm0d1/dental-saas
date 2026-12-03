"use client";

import React, { useMemo } from "react";
import ToothSpinner from "@/components/common/ToothSpinner";
import { useLocale } from "@/hooks";
import {
  BookedAppointmentInterval,
  generateSlots,
  TimeSlotOption,
} from "@/features/appointments/utils/slots";

export interface TimeSlotPickerProps {
  date: string;
  value: string;
  onChange: (time: string) => void;
  durationMinutes: number;
  bookedAppointments: BookedAppointmentInterval[];
  disabled?: boolean;
  isLoading?: boolean;
  /** Include this HH:mm in options even when off the slot grid (edit mode). */
  extraSlotTime?: string | null;
  hoursBounds?: { open: string; close: string } | null;
  id?: string;
  className?: string;
}

export function TimeSlotPicker({
  date,
  value,
  onChange,
  durationMinutes,
  bookedAppointments,
  disabled = false,
  isLoading = false,
  extraSlotTime,
  hoursBounds,
  id,
  className = "",
}: TimeSlotPickerProps) {
  const { t } = useLocale();

  const allSlots: TimeSlotOption[] = useMemo(
    () =>
      generateSlots(
        date,
        bookedAppointments,
        durationMinutes,
        new Date(),
        extraSlotTime,
        hoursBounds
      ),
    [date, bookedAppointments, durationMinutes, extraSlotTime, hoursBounds]
  );

  const freeSlots = useMemo(
    () => allSlots.filter((s) => !s.disabled),
    [allSlots]
  );

  const inputClass =
    "w-full h-10 px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:outline-hidden";

  if (disabled) {
    return (
      <p className="text-sm text-gray-500 dark:text-gray-400">
        {t(
          "appointments.selectDoctorAndDateForSlots",
          "Select a doctor and date to see available times."
        )}
      </p>
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 h-10 text-sm text-gray-500 dark:text-gray-400">
        <ToothSpinner size={16} />
        <span>{t("appointments.loadingTimeSlots", "Loading available times…")}</span>
      </div>
    );
  }

  if (freeSlots.length === 0) {
    return (
      <p className="text-sm text-amber-700 dark:text-amber-400">
        {t(
          "appointments.noFreeSlots",
          "No free slots for this doctor on this day."
        )}
      </p>
    );
  }

  return (
    <select
      id={id}
      required
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`${inputClass} ${className}`}
    >
      <option value="" disabled>
        {t("appointments.selectTimeSlot", "Select a time")}
      </option>
      {freeSlots.map((slot) => (
        <option key={slot.value} value={slot.value}>
          {slot.value}
        </option>
      ))}
    </select>
  );
}
