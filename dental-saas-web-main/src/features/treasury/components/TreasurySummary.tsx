"use client";

import React from "react";
import { clinicTimeLabel } from "@/features/waitlist/utils/clinicDateTime";
import { useLocale } from "@/hooks";
import { moneySign, sumMoney } from "../money";
import { TreasuryDayReport } from "../types";

interface TreasurySummaryProps {
  day: TreasuryDayReport;
  timezone: string;
  canReview?: boolean;
  onReview?: () => void;
}

function moneyText(
  value: string | null,
  formatCurrency: (amount: string, currency?: string, options?: { minimumFractionDigits: number; maximumFractionDigits: number }) => string,
): string {
  if (!value) return "—";
  return formatCurrency(value, "EGP", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function differenceClass(value: string | null): string {
  const sign = moneySign(value);
  if (sign === "negative") return "text-rose-600 dark:text-rose-400";
  if (sign === "positive") return "text-emerald-600 dark:text-emerald-400";
  return "text-gray-900 dark:text-white";
}

export function TreasurySummary({ day, timezone, canReview = false, onReview }: TreasurySummaryProps) {
  const { t, locale, formatCurrency } = useLocale();
  const isArabic = locale === "ar";
  if (day.blind || !day.opening_cash || !day.cash) return null;

  const cashIn = sumMoney([day.cash.payments, day.cash.movements_in]);
  const cashOut = sumMoney([day.cash.refunds, day.cash.expenses, day.cash.movements_out]);
  const counted = day.closing?.counted_cash ?? null;
  const difference = day.closing?.difference ?? null;
  // Differs from the day difference only when a hand-over already explained part of it.
  const countDifference = day.closing?.count_difference ?? null;
  const showCountDifference = countDifference !== null && countDifference !== difference;
  const reviewedBy = day.closing?.reviewed_by ?? null;
  const reviewedTime = day.closing?.reviewed_at
    ? clinicTimeLabel(day.closing.reviewed_at, timezone, isArabic)
    : "";
  const showReview = (canReview && day.closing?.needs_review === true) || reviewedBy !== null || Boolean(day.closing?.review_note);
  const reviewBlock = showReview ? (
    <>
      {canReview && day.closing?.needs_review && onReview && (
        <button
          type="button"
          onClick={onReview}
          className="mt-3 rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white"
        >
          {t("treasury.markReviewed", "Mark as reviewed")}
        </button>
      )}
      {reviewedBy && (
        <p className="mt-2 text-sm font-medium text-gray-800 dark:text-gray-100">
          {t("treasury.reviewedByAt", "Reviewed by {name} at {time}")
            .replace("{name}", reviewedBy.name)
            .replace("{time}", reviewedTime)}
        </p>
      )}
      {day.closing?.review_note ? (
        <p className="mt-1 text-sm text-gray-700 dark:text-gray-200">{day.closing.review_note}</p>
      ) : null}
    </>
  ) : null;

  const cards = [
    { label: t("treasury.openingCash", "Opening cash"), hint: "", value: moneyText(day.opening_cash, formatCurrency) },
    { label: t("treasury.cashIn", "Cash in"), hint: t("treasury.cashInHint", "Cash payments and cash added"), value: moneyText(cashIn, formatCurrency) },
    { label: t("treasury.cashOut", "Cash out"), hint: t("treasury.cashOutHint", "Cash refunds, cash expenses, and cash removed"), value: moneyText(cashOut, formatCurrency) },
    { label: t("treasury.expectedCash", "Expected cash"), hint: "", value: moneyText(day.cash.expected, formatCurrency) },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {cards.map((card) => (
        <div key={card.label} className="rounded-xl border border-gray-200 bg-white p-4 shadow-xs dark:border-gray-800 dark:bg-gray-900">
          <span className="block text-xs font-semibold uppercase text-gray-500">{card.label}</span>
          {card.hint && <span className="mt-1 block text-xs text-gray-400">{card.hint}</span>}
          <span className="mt-2 block font-mono text-2xl font-bold text-gray-900 dark:text-white">{card.value}</span>
        </div>
      ))}
      {counted !== null && (
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-xs dark:border-gray-800 dark:bg-gray-900">
          <span className="block text-xs font-semibold uppercase text-gray-500">{t("treasury.countedCash", "Counted cash")}</span>
          <span className="mt-2 block font-mono text-2xl font-bold text-gray-900 dark:text-white">{moneyText(counted, formatCurrency)}</span>
        </div>
      )}
      {difference != null && (
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-xs dark:border-gray-800 dark:bg-gray-900">
          <span className="block text-xs font-semibold uppercase text-gray-500">{t("treasury.difference", "Difference")}</span>
          <span data-testid="treasury-difference" className={`mt-2 block font-mono text-2xl font-bold ${differenceClass(difference)}`}>
            {moneyText(difference, formatCurrency)}
          </span>
          {!showCountDifference && reviewBlock}
        </div>
      )}
      {showCountDifference && (
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-xs dark:border-gray-800 dark:bg-gray-900">
          <span className="block text-xs font-semibold uppercase text-gray-500">
            {t("treasury.countDifference", "Count difference since the last hand-over")}
          </span>
          <span data-testid="treasury-count-difference" className={`mt-2 block font-mono text-2xl font-bold ${differenceClass(countDifference)}`}>
            {moneyText(countDifference, formatCurrency)}
          </span>
          {reviewBlock}
        </div>
      )}
      {difference == null && reviewBlock && (
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-xs dark:border-gray-800 dark:bg-gray-900">
          {reviewBlock}
        </div>
      )}
    </div>
  );
}
