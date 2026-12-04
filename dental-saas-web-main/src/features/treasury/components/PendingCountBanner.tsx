"use client";

import React from "react";
import { formatCalendarDate } from "@/features/lab-works/utils/labWorkDates";
import { useLocale } from "@/hooks";

interface PendingCountBannerProps {
  dates: string[];
  onSelectDate: (date: string) => void;
}

export function PendingCountBanner({ dates, onSelectDate }: PendingCountBannerProps) {
  const { t, locale } = useLocale();
  if (dates.length === 0) return null;

  return (
    <section
      aria-label={t("treasury.pendingBanner", "Record the cash count for these days.")}
      className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/40 dark:bg-amber-950/30"
    >
      <p className="text-sm font-medium text-amber-900 dark:text-amber-100">
        {t("treasury.pendingBanner", "Record the cash count for these days.")}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {dates.map((date) => (
          <button
            key={date}
            type="button"
            onClick={() => onSelectDate(date)}
            className="rounded-md bg-white px-3 py-1.5 text-sm font-medium text-amber-900 ring-1 ring-amber-200 dark:bg-gray-900 dark:text-amber-100 dark:ring-amber-900/50"
          >
            {t("treasury.viewPendingDay", "Record count for {date}").replace(
              "{date}",
              formatCalendarDate(date, locale),
            )}
          </button>
        ))}
      </div>
    </section>
  );
}
