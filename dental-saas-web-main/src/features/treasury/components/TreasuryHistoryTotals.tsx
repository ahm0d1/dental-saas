"use client";

import React from "react";
import { useEnumLabels, useLocale } from "@/hooks";
import { amountOrZero, moneySign } from "../money";
import { PAYMENT_METHODS, TreasuryHistoryTotals as Totals } from "../types";

interface TreasuryHistoryTotalsProps {
  totals: Totals;
}

export function TreasuryHistoryTotals({ totals }: TreasuryHistoryTotalsProps) {
  const { t, formatCurrency } = useLocale();
  const { getLabel } = useEnumLabels();
  const format = (value: string) =>
    formatCurrency(value, "EGP", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const sign = moneySign(totals.difference);
  const differenceClass =
    sign === "negative"
      ? "text-rose-600 dark:text-rose-400"
      : sign === "positive"
        ? "text-emerald-600 dark:text-emerald-400"
        : "text-gray-900 dark:text-white";

  const groups = [
    { title: t("treasury.payments", "Payments"), rows: totals.payments },
    { title: t("treasury.refunds", "Refunds"), rows: totals.refunds },
    { title: t("treasury.expenses", "Expenses"), rows: totals.expenses },
  ];

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
        {t("treasury.historyTotals", "Range totals")}
      </h2>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {groups.map((group) => (
          <section
            key={group.title}
            className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900"
          >
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{group.title}</h3>
            <dl className="mt-3 space-y-2">
              {PAYMENT_METHODS.filter(
                (method) => method !== "other" || moneySign(amountOrZero(group.rows?.[method])) !== "zero",
              ).map((method) => (
                <div key={method} className="flex items-center justify-between gap-3 text-sm">
                  <dt className="text-gray-600 dark:text-gray-300">{getLabel("paymentMethod", method)}</dt>
                  <dd className="font-mono text-gray-900 dark:text-white">{format(amountOrZero(group.rows?.[method]))}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        <section className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
            {t("treasury.movements", "Cash movements")}
          </h3>
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex items-center justify-between gap-3">
              <dt className="text-gray-600 dark:text-gray-300">{t("treasury.movementsIn", "Movements in")}</dt>
              <dd className="font-mono text-gray-900 dark:text-white">{format(totals.movements_in)}</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-gray-600 dark:text-gray-300">{t("treasury.movementsOut", "Movements out")}</dt>
              <dd className="font-mono text-gray-900 dark:text-white">{format(totals.movements_out)}</dd>
            </div>
          </dl>
        </section>
        <section className="rounded-xl border border-sky-200 bg-sky-50 p-4 dark:border-sky-900/40 dark:bg-sky-950/30">
          <h3 className="text-sm font-semibold text-sky-950 dark:text-sky-100">
            {t("treasury.deductions", "Deductions")}
          </h3>
          <p className="mt-1 text-xs text-sky-800 dark:text-sky-200">
            {t("treasury.deductionsHint", "Shown for information. Deductions are not cash in the box.")}
          </p>
          <p className="mt-3 font-mono text-2xl font-bold text-sky-950 dark:text-sky-50">{format(totals.deductions)}</p>
        </section>
        <section className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
            {t("treasury.totalDifference", "Total difference")}
          </h3>
          <p data-testid="treasury-history-difference" className={`mt-3 font-mono text-2xl font-bold ${differenceClass}`}>
            {format(totals.difference)}
          </p>
        </section>
      </div>
    </section>
  );
}
