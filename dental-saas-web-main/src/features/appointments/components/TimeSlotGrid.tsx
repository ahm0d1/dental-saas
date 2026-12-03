"use client";

import React, { useMemo } from "react";
import ToothSpinner from "@/components/common/ToothSpinner";
import { useLocale } from "@/hooks";
import {
  BookedAppointmentInterval,
  generateSlots,
} from "@/features/appointments/utils/slots";

/** "14:30" -> "02:30 PM" / "02:30 م" (display only; the value stays HH:mm). */
function toAmPm(time: string, isArabic: boolean): string {
  const [h, m] = time.split(":").map((p) => Number.parseInt(p, 10));
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(hour12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${h < 12 ? (isArabic ? "ص" : "AM") : (isArabic ? "م" : "PM")}`;
}

export interface TimeSlotGridProps {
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
}

/**
 * Button-grid variant of TimeSlotPicker: same slot source (generateSlots), free slots only.
 */
export function TimeSlotGrid({
  date,
  value,
  onChange,
  durationMinutes,
  bookedAppointments,
  disabled = false,
  isLoading = false,
  extraSlotTime,
  hoursBounds,
}: TimeSlotGridProps) {
  const { t, locale } = useLocale();

  const freeSlots = useMemo(
    () =>
      generateSlots(
        date,
        bookedAppointments,
        durationMinutes,
        new Date(),
        extraSlotTime,
        hoursBounds
      ).filter((s) => !s.disabled),
    [date, bookedAppointments, durationMinutes, extraSlotTime, hoursBounds]
  );

  if (disabled) {
    return (
      <p className="py-6 text-center text-sm text-gray-500 dark:text-gray-400">
        {t(
          "appointments.selectDoctorAndDateForSlots",
          "Select a doctor and date to see available times."
        )}
      </p>
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 py-6 text-sm text-gray-500 dark:text-gray-400">
        <ToothSpinner size={16} />
        <span>{t("appointments.loadingTimeSlots", "Loading available times…")}</span>
      </div>
    );
  }

  if (freeSlots.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-amber-700 dark:text-amber-400">
        {t("appointments.noFreeSlots", "No free slots for this doctor on this day.")}
      </p>
    );
  }

  return (
    <div
      role="radiogroup"
      aria-label={t("appointments.appointmentTime", "Time")}
      className="grid max-h-64 grid-cols-3 gap-2 overflow-y-auto pe-1"
    >
      {freeSlots.map((slot) => {
        const selected = slot.value === value;
        return (
          <button
            key={slot.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(slot.value)}
            className={`h-10 rounded-[10px] border text-sm font-medium tabular-nums transition-colors ${
              selected
                ? "border-brand-500 bg-brand-500 text-white shadow-theme-xs"
                : "border-gray-200 bg-white text-gray-700 hover:border-brand-300 hover:bg-brand-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:border-brand-500/50 dark:hover:bg-brand-500/10"
            }`}
          >
            {toAmPm(slot.value, locale === "ar")}
          </button>
        );
      })}
    </div>
  );
}
