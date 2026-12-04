"use client";

import React from "react";
import { useEnumLabels, useLocale } from "@/hooks";
import { ALL_PAYMENT_METHODS, PaymentMethod } from "@/types";
import { amountOrZero, moneySign, sumMoney } from "../money";
import { TreasuryUserTotals } from "../types";

interface TreasuryByPersonProps {
  rows: TreasuryUserTotals[];
}

export function TreasuryByPerson({ rows }: TreasuryByPersonProps) {
  const { t, formatCurrency } = useLocale();
  const { getLabel } = useEnumLabels();
  const format = (value: string | null) =>
    value
      ? formatCurrency(value, "EGP", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : "—";
  const showOther = rows.some((row) => moneySign(amountOrZero(row.payments?.other)) !== "zero");
  const methods = ALL_PAYMENT_METHODS.filter((method) => method !== "other" || showOther);
  const headerFor = (method: PaymentMethod) =>
    method === "cash" ? t("treasury.cashCollected", "Cash collected") : getLabel("paymentMethod", method);

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
        {t("treasury.byPerson", "By person")}
      </h2>
      <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800">
        <table className="min-w-full text-sm" aria-label={t("treasury.byPerson", "By person")}>
          <thead className="bg-gray-50 text-left text-xs uppercase text-gray-500 dark:bg-gray-900">
            <tr>
              <th className="px-3 py-2 font-semibold">{t("treasury.personName", "Name")}</th>
              {methods.map((method) => (
                <th key={method} className="px-3 py-2 font-semibold">{headerFor(method)}</th>
              ))}
              <th className="px-3 py-2 font-semibold">{t("treasury.deductions", "Deductions")}</th>
              <th className="px-3 py-2 font-semibold">{t("treasury.refunds", "Refunds")}</th>
              <th className="px-3 py-2 font-semibold">{t("treasury.expenses", "Expenses")}</th>
              <th className="px-3 py-2 font-semibold">{t("treasury.cashNet", "Cash net")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const refunds = sumMoney(Object.values(row.refunds));
              const expenses = sumMoney(Object.values(row.expenses));
              return (
                <tr key={row.user?.id ?? `unknown-${index}`} className="border-t border-gray-100 dark:border-gray-800">
                  <td className="px-3 py-2 font-medium text-gray-900 dark:text-white">
                    {row.user?.name?.trim() || t("treasury.unknownUser", "Unknown")}
                  </td>
                  {methods.map((method) => (
                    <td key={method} className="px-3 py-2 font-mono">{format(amountOrZero(row.payments?.[method]))}</td>
                  ))}
                  <td className="px-3 py-2 font-mono">{format(row.deductions)}</td>
                  <td className="px-3 py-2 font-mono">{format(refunds)}</td>
                  <td className="px-3 py-2 font-mono">{format(expenses)}</td>
                  <td className="px-3 py-2 font-mono font-semibold">{format(row.cash_net)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
