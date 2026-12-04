"use client";

import React, { useMemo } from "react";
import { Appointment } from "@/types";
import { useClinicHours } from "@/features/clinic/hours/useClinicHours";
import { monthGridLeadingDayCount } from "@/lib/dateUtils";
import { formatTime, intlLocale } from "@/lib/i18n/formatters";
import { useLocale } from "@/hooks";

interface CalendarMonthlyGridProps {
  currentDate: Date;
  appointments: Appointment[];
  searchQuery: string;
  onSelectAppointment: (appt: Appointment) => void;
  onSlotClick?: (date: Date) => void;
}

const ACCENT_CLASSES = [
  "border-s-blue-500 bg-blue-50/70 text-blue-800 dark:bg-blue-950/40 dark:text-blue-300",
  "border-s-rose-500 bg-rose-50/70 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300",
  "border-s-amber-500 bg-amber-50/70 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
  "border-s-emerald-500 bg-emerald-50/70 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300",
  "border-s-purple-500 bg-purple-50/70 text-purple-800 dark:bg-purple-950/40 dark:text-purple-300",
];

export const CalendarMonthlyGrid: React.FC<CalendarMonthlyGridProps> = ({
  currentDate,
  appointments,
  searchQuery,
  onSelectAppointment,
  onSlotClick,
}) => {
  const { t, locale } = useLocale();
  const { isClosedDay } = useClinicHours();

  const dayHeaders = useMemo(() => {
    const formatter = new Intl.DateTimeFormat(intlLocale(locale), { weekday: "short" });
    const saturday = new Date(2024, 0, 6);
    return Array.from({ length: 7 }, (_, i) => {
      const day = new Date(saturday);
      day.setDate(saturday.getDate() + i);
      return formatter.format(day);
    });
  }, [locale]);

  // Filter appointments for the current month and search query
  const filteredAppointments = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return appointments.filter((appt) => {
      if (!appt.scheduled_at) return false;
      if (q) {
        const patientName = appt.patient?.name?.toLowerCase() || "";
        const doctorName = appt.doctor?.name?.toLowerCase() || "";
        const notes = appt.notes?.toLowerCase() || "";
        return patientName.includes(q) || doctorName.includes(q) || notes.includes(q);
      }
      return true;
    });
  }, [appointments, searchQuery]);

  // Generate calendar days for month grid
  const calendarCells = useMemo(() => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();

    const firstDayOfMonth = new Date(year, month, 1);
    const lastDayOfMonth = new Date(year, month + 1, 0);

    const firstDayIndex = monthGridLeadingDayCount(firstDayOfMonth);
    const daysInMonth = lastDayOfMonth.getDate();

    const todayStr = new Date().toDateString();
    const cells: {
      date: Date;
      dayNumber: number;
      isCurrentMonth: boolean;
      isToday: boolean;
      isSunday: boolean;
      appointments: Appointment[];
    }[] = [];

    // Prev month padding
    const prevMonthLastDay = new Date(year, month, 0).getDate();
    for (let i = firstDayIndex - 1; i >= 0; i--) {
      const d = new Date(year, month - 1, prevMonthLastDay - i);
      cells.push({
        date: d,
        dayNumber: d.getDate(),
        isCurrentMonth: false,
        isToday: d.toDateString() === todayStr,
        isSunday: d.getDay() === 0,
        appointments: [],
      });
    }

    // Current month days
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(year, month, day);

      const dayAppts = filteredAppointments.filter((appt) => {
        const a = new Date(appt.scheduled_at);
        return (
          a.getFullYear() === d.getFullYear() &&
          a.getMonth() === d.getMonth() &&
          a.getDate() === d.getDate()
        );
      });

      cells.push({
        date: d,
        dayNumber: day,
        isCurrentMonth: true,
        isToday: d.toDateString() === todayStr,
        isSunday: d.getDay() === 0,
        appointments: dayAppts,
      });
    }

    // Next month padding to complete 35 or 42 grid cells
    const remaining = (7 - (cells.length % 7)) % 7;
    for (let i = 1; i <= remaining; i++) {
      const d = new Date(year, month + 1, i);
      cells.push({
        date: d,
        dayNumber: d.getDate(),
        isCurrentMonth: false,
        isToday: d.toDateString() === todayStr,
        isSunday: d.getDay() === 0,
        appointments: [],
      });
    }

    return cells;
  }, [currentDate, filteredAppointments]);

  return (
    <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden select-none">
      {/* Week Headers */}
      <div className="grid grid-cols-7 border-b border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-850 text-center py-3 text-xs font-bold text-gray-600 dark:text-gray-300">
        {dayHeaders.map((dh, idx) => (
          <div
            key={dh}
            className={`border-e border-gray-200/80 dark:border-gray-800 last:border-e-0 ${
              idx === 1 ? "text-rose-500 dark:text-rose-400" : ""
            }`}
          >
            {dh}
          </div>
        ))}
      </div>

      {/* Days Matrix */}
      <div className="grid grid-cols-7 auto-rows-fr bg-gray-200/60 dark:bg-gray-800 gap-[1px]">
        {calendarCells.map((cell, idx) => {
          const closed = cell.isCurrentMonth && isClosedDay(cell.date);
          return (
          <div
            key={idx}
            onClick={() => {
              if (cell.isCurrentMonth && !closed) {
                const clickDate = new Date(cell.date);
                clickDate.setHours(9, 0, 0, 0);
                onSlotClick?.(clickDate);
              }
            }}
            className={`min-h-[118px] p-2 flex flex-col transition-colors ${
              closed
                ? "cursor-not-allowed bg-gray-100/90 dark:bg-gray-800/60"
                : cell.isCurrentMonth
                  ? "cursor-pointer bg-white dark:bg-gray-900 hover:bg-gray-50/80 dark:hover:bg-gray-850"
                  : "bg-gray-50/50 dark:bg-gray-900/40 text-gray-400 dark:text-gray-600"
            }`}
          >
            {/* Day Header */}
            <div className="flex items-center justify-between mb-1.5">
              <span
                className={`text-xs font-semibold rounded-full w-6 h-6 flex items-center justify-center ${
                  cell.isToday
                    ? "bg-brand-500 text-white font-bold shadow-xs"
                    : cell.isSunday && cell.isCurrentMonth
                    ? "text-rose-500 dark:text-rose-400"
                    : cell.isCurrentMonth
                    ? "text-gray-700 dark:text-gray-300"
                    : "text-gray-400 dark:text-gray-600"
                }`}
              >
                {cell.dayNumber}
              </span>

              {cell.appointments.length > 0 && (
                <span className="text-[10px] font-medium text-gray-400 dark:text-gray-500">
                  {cell.appointments.length}{" "}
                  {cell.appointments.length === 1
                    ? t("appointments.appt", "appt")
                    : t("appointments.appts", "appts")}
                </span>
              )}
            </div>

            {/* Appointment Chips */}
            <div className="flex-1 space-y-1 overflow-hidden">
              {cell.appointments.slice(0, 3).map((appt, aIdx) => {
                const timeStr = formatTime(appt.scheduled_at, locale, {
                  hour: "numeric",
                  minute: "2-digit",
                });
                const accentClass = ACCENT_CLASSES[aIdx % ACCENT_CLASSES.length];

                return (
                  <div
                    key={appt.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectAppointment(appt);
                    }}
                    className={`px-1.5 py-1 rounded-md text-[10px] font-medium border-s-[3px] truncate transition-transform hover:scale-[1.02] ${accentClass}`}
                    title={`${appt.patient?.name} - ${timeStr}`}
                  >
                    <span className="font-bold me-1">{timeStr}</span>
                    <span>{appt.patient?.name || t("appointments.patient", "Patient")}</span>
                  </div>
                );
              })}

              {cell.appointments.length > 3 && (
                <div className="text-[10px] font-semibold text-brand-600 dark:text-brand-400 px-1 pt-0.5">
                  +{cell.appointments.length - 3} {t("appointments.moreInSlot", "more")}
                </div>
              )}
            </div>
          </div>
          );
        })}
      </div>
    </div>
  );
};
