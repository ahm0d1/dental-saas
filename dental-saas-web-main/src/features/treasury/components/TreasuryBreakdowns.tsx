"use client";

import React from "react";
import { useEnumLabels, useLocale } from "@/hooks";
import { PaymentMethod } from "@/types";
import { amountOrZero, moneySign } from "../money";
import { CASH_MOVEMENT_TYPES, EXPENSE_CATEGORIES, PAYMENT_METHODS, TreasuryDayReport } from "../types";

interface TreasuryBreakdownsProps {
  day: TreasuryDayReport;
}

export function TreasuryBreakdowns({ day }: TreasuryBreakdownsProps) {
  const { t, formatCurrency } = useLocale();
  const { getLabel } = useEnumLabels();
  if (day.blind) return null;

  const byMethod = day.by_method;
  const expensesByCategory = day.expenses_by_category;
  const movementsByType = day.movements_by_type;
  const deductions = day.deductions;

  const format = (value: string) =>
    formatCurrency(value, "EGP", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const groups: { title: string; rows: { label: string; value: string }[] }[] = [];

  const methodRows = (amounts: Partial<Record<PaymentMethod, string>> | undefined) =>
    PAYMENT_METHODS.filter(
      (method) => method !== "other" || moneySign(amountOrZero(amounts?.[method])) !== "zero",
    ).map((method) => ({
      label: getLabel("paymentMethod", method),
      value: amountOrZero(amounts?.[method]),
    }));

  if (byMethod) {
    groups.push(
      {
        title: t("treasury.payments", "Payments"),
        rows: methodRows(byMethod.payments),
      },
      {
        title: t("treasury.refunds", "Refunds"),
        rows: methodRows(byMethod.refunds),
      },
      {
        title: t("treasury.expenses", "Expenses"),
        rows: methodRows(byMethod.expenses),
      },
    );
  }

  if (expensesByCategory) {
    groups.push({
      title: t("treasury.expensesByCategory", "Expenses by category"),
      rows: EXPENSE_CATEGORIES.map((category) => ({
        label: t(`expenses.categories.${category}`, category),
        value: expensesByCategory[category],
      })),
    });
  }

  if (movementsByType) {
    groups.push({
      title: t("treasury.movements", "Cash movements"),
      rows: CASH_MOVEMENT_TYPES.map((type) => ({
        label: t(`treasury.movementTypes.${type}`, type),
        value: movementsByType[type],
      })),
    });
  }

  if (groups.length === 0 && deductions == null) return null;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {groups.map((group, index) => (
        <section key={`${group.title}-${index}`} className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white">{group.title}</h2>
          <dl className="mt-3 space-y-2">
            {group.rows.map((row) => (
              <div key={row.label} className="flex items-center justify-between gap-3 text-sm">
                <dt className="text-gray-600 dark:text-gray-300">{row.label}</dt>
                <dd className="font-mono text-gray-900 dark:text-white">{format(row.value)}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      {deductions != null && (
        <section className="rounded-xl border border-sky-200 bg-sky-50 p-4 dark:border-sky-900/40 dark:bg-sky-950/30">
          <h2 className="text-sm font-semibold text-sky-950 dark:text-sky-100">{t("treasury.deductions", "Deductions")}</h2>
          <p className="mt-1 text-xs text-sky-800 dark:text-sky-200">
            {t("treasury.deductionsHint", "Shown for information. Deductions are not cash in the box.")}
          </p>
          <p className="mt-3 font-mono text-2xl font-bold text-sky-950 dark:text-sky-50">{format(deductions)}</p>
        </section>
      )}
    </div>
  );
}
