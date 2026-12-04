"use client";

import React, { useMemo } from "react";
import ToothSpinner from "@/components/common/ToothSpinner";
import { useLocale } from "@/hooks";
import {
  BookedAppointmentInterval,
  generateSlots,
  TimeSlotOption,
  visibleSlots,
} from "@/features/appointments/utils/slots";
import { SelectMenu } from "@/components/form/SelectMenu";
import { formatTimeAmPm } from "@/lib/dateUtils";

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
  const { t, locale } = useLocale();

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
    () => visibleSlots(allSlots, durationMinutes, value),
    [allSlots, durationMinutes, value]
  );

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
    <SelectMenu
      id={id}
      required
      dir="ltr"
      value={value}
      onChange={onChange}
      placeholder={t("appointments.selectTimeSlot", "Select a time")}
      className={className}
      options={freeSlots.map((slot) => ({ value: slot.value, label: formatTimeAmPm(slot.value, locale === "ar") }))}
    />
  );
}
