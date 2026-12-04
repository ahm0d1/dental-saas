"use client";

import React from "react";
import { clinicTimeLabel } from "@/features/waitlist/utils/clinicDateTime";
import { useLocale } from "@/hooks";
import { moneySign } from "../money";
import { TreasuryEarlierClosing } from "../types";

interface TreasuryEarlierClosingsProps {
  closings: TreasuryEarlierClosing[];
  timezone: string;
}

function when(iso: string | null | undefined, timezone: string, isArabic: boolean): string {
  if (!iso) return "";
  return clinicTimeLabel(iso, timezone, isArabic);
}

export function TreasuryEarlierClosings({ closings, timezone }: TreasuryEarlierClosingsProps) {
  const { t, locale, formatCurrency } = useLocale();
  const isArabic = locale === "ar";
  if (closings.length === 0) return null;

  const format = (value: string) =>
    formatCurrency(value, "EGP", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return (
    <section className="space-y-3">
      <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
        {t("treasury.earlierClosings", "Earlier closings of this day")}
      </h2>
      <div className="space-y-3">
        {closings.map((closing) => {
          const sign = moneySign(closing.difference);
          const differenceClass =
            sign === "negative"
              ? "text-rose-600 dark:text-rose-400"
              : sign === "positive"
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-gray-900 dark:text-white";
          const reopenedBy = closing.reopened_by?.name ?? t("treasury.unknownUser", "Unknown");
          return (
            <article
              key={closing.closed_at}
              className="space-y-1 rounded-xl border border-gray-200 bg-white p-4 text-sm dark:border-gray-800 dark:bg-gray-900"
            >
              <p className="text-gray-700 dark:text-gray-200">
                {t("treasury.expectedCash", "Expected cash")}: {format(closing.expected_cash)}
              </p>
              <p className="text-gray-700 dark:text-gray-200">
                {t("treasury.countedCash", "Counted cash")}:{" "}
                {closing.counted_cash == null ? t("treasury.notCounted", "Not counted") : format(closing.counted_cash)}
              </p>
              <p className="text-gray-700 dark:text-gray-200">
                {t("treasury.difference", "Difference")}:{" "}
                <span data-testid="earlier-closing-difference" className={`font-semibold ${differenceClass}`}>
                  {closing.difference == null ? "—" : format(closing.difference)}
                </span>
              </p>
              <p className="font-medium text-gray-800 dark:text-gray-100">
                {closing.auto_closed
                  ? t("treasury.closedAutomatically", "Closed automatically")
                  : t("treasury.closedBy", "Closed by {name}").replace(
                      "{name}",
                      closing.closed_by?.name ?? t("treasury.unknownUser", "Unknown"),
                    )}
              </p>
              {closing.counted_by && (
                <p className="text-gray-700 dark:text-gray-200">
                  {t("treasury.countedByAt", "Counted by {name} at {time}")
                    .replace("{name}", closing.counted_by.name)
                    .replace("{time}", when(closing.counted_at, timezone, isArabic))}
                </p>
              )}
              {closing.notes ? (
                <p className="text-gray-700 dark:text-gray-200">
                  {t("treasury.notes", "Notes")}: {closing.notes}
                </p>
              ) : null}
              {closing.reviewed_by && (
                <p className="text-gray-700 dark:text-gray-200">
                  {t("treasury.reviewedByAt", "Reviewed by {name} at {time}")
                    .replace("{name}", closing.reviewed_by.name)
                    .replace("{time}", when(closing.reviewed_at, timezone, isArabic))}
                </p>
              )}
              {closing.review_note ? (
                <p className="text-gray-700 dark:text-gray-200">{closing.review_note}</p>
              ) : null}
              <p className="text-gray-700 dark:text-gray-200">
                {t("treasury.reopenedByAt", "Reopened by {name} at {time}")
                  .replace("{name}", reopenedBy)
                  .replace("{time}", when(closing.reopened_at, timezone, isArabic))}
              </p>
            </article>
          );
        })}
      </div>
    </section>
  );
}
