"use client";

import React, { useEffect, useState } from "react";
import { DateFilter } from "@/components/common/DateFilter";
import { formatCalendarDate } from "@/features/lab-works/utils/labWorkDates";
import { clinicTimeLabel } from "@/features/waitlist/utils/clinicDateTime";
import { formatTimeAmPm } from "@/lib/dateUtils";
import { useCan, useLocale } from "@/hooks";
import { TreasuryDayReport, TreasuryStatus } from "../types";

interface TreasuryHeaderProps {
  status: TreasuryStatus;
  selectedDate: string;
  day: TreasuryDayReport | null;
  canClose: boolean;
  showClosedDay: boolean;
  showDayPicker: boolean;
  onSelectDate: (date: string) => void;
  onCloseDay: () => void;
  onRecordCount: () => void;
}

export function TreasuryHeader({
  status,
  selectedDate,
  day,
  canClose,
  showClosedDay,
  showDayPicker,
  onSelectDate,
  onCloseDay,
  onRecordCount,
}: TreasuryHeaderProps) {
  const { t, locale } = useLocale();
  const isArabic = locale === "ar";
  const canViewHistory = useCan("treasury:history");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const hours = status.working_hours_today;
  const autoCloseTime = status.auto_close_at
    ? clinicTimeLabel(status.auto_close_at, status.timezone, isArabic)
    : "";
  const receptionCloseAt = status.reception_close_from ? new Date(status.reception_close_from).getTime() : Number.NaN;
  const receptionCloseTime =
    status.reception_close_from && !Number.isNaN(receptionCloseAt)
      ? clinicTimeLabel(status.reception_close_from, status.timezone, isArabic)
      : "";
  const closeLocked =
    !canViewHistory &&
    selectedDate === status.today &&
    receptionCloseTime !== "" &&
    nowMs < receptionCloseAt;

  useEffect(() => {
    if (canViewHistory) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [canViewHistory]);

  const needsCount = day?.status === "closed" && day.closing?.counted_cash === null;
  // working_hours_today and auto_close_at describe today and the current business date only.
  const isToday = selectedDate === status.today;
  const isCurrentOpenDay = selectedDate === status.current_business_date && day?.status === "open";
  // A day that has not started cannot be closed (the API answers 422).
  const canCloseSelected = canClose && day?.status === "open" && selectedDate <= status.today;
  const countedAtTime = day?.closing?.counted_at
    ? clinicTimeLabel(day.closing.counted_at, status.timezone, isArabic)
    : "";

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
              {t("treasury.pageTitle", "Treasury")}
            </h1>
            {day && (
              <span
                className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${
                  day.status === "open"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/40 dark:bg-emerald-950/40 dark:text-emerald-300"
                    : "border-gray-200 bg-gray-100 text-gray-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
                }`}
              >
                {day.status === "open" ? t("treasury.open", "Open") : t("treasury.closed", "Closed")}
              </span>
            )}
          </div>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {formatCalendarDate(selectedDate, locale)}
          </p>
          {isToday && (
            <p className="text-sm text-gray-600 dark:text-gray-300">
              {hours.is_open
                ? t("treasury.hours", "{open} - {close}")
                    .replace("{open}", formatTimeAmPm(hours.open, isArabic))
                    .replace("{close}", formatTimeAmPm(hours.close, isArabic))
                : t("treasury.clinicClosedToday", "The clinic is closed today.")}
            </p>
          )}
          {autoCloseTime && isCurrentOpenDay && (
            <p className="text-sm text-gray-600 dark:text-gray-300">
              {t("treasury.autoCloseAt", "Closes automatically at {time}").replace("{time}", autoCloseTime)}
            </p>
          )}
          {day?.status === "closed" && day.closing && (
            <p className="text-sm font-medium text-gray-800 dark:text-gray-100">
              {day.closing.auto_closed
                ? t("treasury.closedAutomatically", "Closed automatically")
                : t("treasury.closedBy", "Closed by {name}").replace("{name}", day.closing.closed_by?.name ?? "—")}
            </p>
          )}
          {day?.closing?.counted_by && countedAtTime && (
            <p className="text-sm font-medium text-gray-800 dark:text-gray-100" data-testid="treasury-count-status">
              {t("treasury.countedByAt", "Counted by {name} at {time}")
                .replace("{name}", day.closing.counted_by.name)
                .replace("{time}", countedAtTime)}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-end gap-2">
          {showDayPicker && (
            <DateFilter
              id="treasury-day-picker"
              label={t("treasury.pickDay", "Choose a day")}
              value={selectedDate}
              onChange={onSelectDate}
            />
          )}
          {selectedDate !== status.current_business_date && (
            <button
              type="button"
              onClick={() => onSelectDate(status.current_business_date)}
              className="rounded-md border border-gray-200 px-3 py-2 text-sm dark:border-gray-700"
            >
              {t("treasury.currentDay", "Current day")}
            </button>
          )}
          {status.today !== status.current_business_date &&
            status.today !== status.last_closed_date &&
            !status.pending_count_dates.includes(status.today) &&
            selectedDate !== status.today && (
              <button
                type="button"
                onClick={() => onSelectDate(status.today)}
                className="rounded-md border border-gray-200 px-3 py-2 text-sm dark:border-gray-700"
              >
                {t("treasury.today", "Today")}
              </button>
            )}
          {showClosedDay && status.last_closed_date && selectedDate !== status.last_closed_date && (
            <button
              type="button"
              onClick={() => onSelectDate(status.last_closed_date as string)}
              className="rounded-md border border-gray-200 px-3 py-2 text-sm dark:border-gray-700"
            >
              {t("treasury.viewClosedDay", "View closed day")}{" "}
              {formatCalendarDate(status.last_closed_date, locale)}
            </button>
          )}
          {canCloseSelected && (
            <div className="flex flex-col gap-1">
              <button
                type="button"
                onClick={onCloseDay}
                disabled={closeLocked}
                className="rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                {t("treasury.closeNow", "Close now")}
              </button>
              {closeLocked && receptionCloseTime && (
                <p className="text-xs text-gray-600 dark:text-gray-300">
                  {t("treasury.closingAvailableFrom", "Closing is available from {time}").replace(
                    "{time}",
                    receptionCloseTime,
                  )}
                </p>
              )}
            </div>
          )}
          {canClose && needsCount && (
            <button
              type="button"
              onClick={onRecordCount}
              className="rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white"
            >
              {t("treasury.recordCount", "Record cash count")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
