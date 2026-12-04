"use client";

import React from "react";
import { formatCalendarDate } from "@/features/lab-works/utils/labWorkDates";
import { clinicTimeLabel } from "@/features/waitlist/utils/clinicDateTime";
import { useLocale } from "@/hooks";
import { TreasuryStatus } from "../types";

interface OwnerAttentionBannerProps {
  status: TreasuryStatus;
  onSelectDate: (date: string) => void;
}

const buttonClass =
  "rounded-md bg-white px-3 py-1.5 text-sm font-medium text-amber-900 ring-1 ring-amber-200 dark:bg-gray-900 dark:text-amber-100 dark:ring-amber-900/50";

export function OwnerAttentionBanner({ status, onSelectDate }: OwnerAttentionBannerProps) {
  const { t, locale } = useLocale();
  const unreviewed = status.unreviewed_dates ?? [];
  const counts = status.pending_count_dates;
  const handover = status.pending_handover;
  if (counts.length === 0 && unreviewed.length === 0 && !handover) return null;

  const handedAt = handover ? clinicTimeLabel(handover.handed_at, status.timezone, locale === "ar") : "";

  return (
    <section
      aria-label={t("treasury.needsAttention", "Needs your attention")}
      className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/40 dark:bg-amber-950/30"
    >
      <h2 className="text-sm font-medium text-amber-900 dark:text-amber-100">
        {t("treasury.needsAttention", "Needs your attention")}
      </h2>
      <div className="mt-3 space-y-3">
        {counts.length > 0 && (
          <div>
            <p className="text-sm text-amber-900 dark:text-amber-100">
              {t("treasury.waitingForCount", "Waiting for the cash count")}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {counts.map((date) => (
                <button key={date} type="button" onClick={() => onSelectDate(date)} className={buttonClass}>
                  {formatCalendarDate(date, locale)}
                </button>
              ))}
            </div>
          </div>
        )}
        {unreviewed.length > 0 && (
          <div>
            <p className="text-sm text-amber-900 dark:text-amber-100">
              {t("treasury.differencesToReview", "Differences to review")}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {unreviewed.map((date) => (
                <button key={date} type="button" onClick={() => onSelectDate(date)} className={buttonClass}>
                  {formatCalendarDate(date, locale)}
                </button>
              ))}
            </div>
          </div>
        )}
        {handover && (
          <div>
            <p className="text-sm text-amber-900 dark:text-amber-100">
              {t("treasury.handoverNotReceived", "Drawer hand-over not received yet")}
            </p>
            <p className="mt-1 text-sm text-amber-900 dark:text-amber-100">
              {t("treasury.handedOverAt", "{name} handed over at {time}")
                .replace("{name}", handover.handed_by.name)
                .replace("{time}", handedAt)}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
