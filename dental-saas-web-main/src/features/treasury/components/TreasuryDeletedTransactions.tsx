"use client";

import React from "react";
import { clinicTimeLabel } from "@/features/waitlist/utils/clinicDateTime";
import { useEnumLabels, useLocale } from "@/hooks";
import { isPaymentMethod } from "@/types";
import { TreasuryDeletedTransaction } from "../types";

interface TreasuryDeletedTransactionsProps {
  rows: TreasuryDeletedTransaction[];
  timezone: string;
}

function methodLabel(
  method: string | null,
  getLabel: (type: "paymentMethod", value: string) => string,
): string {
  if (!isPaymentMethod(method)) return "—";
  return getLabel("paymentMethod", method);
}

export function TreasuryDeletedTransactions({ rows, timezone }: TreasuryDeletedTransactionsProps) {
  const { t, locale, formatCurrency } = useLocale();
  const { getLabel } = useEnumLabels();
  if (rows.length === 0) return null;

  const format = (value: string) =>
    formatCurrency(value, "EGP", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
        {t("treasury.deletedEntries", "Deleted entries")}
      </h2>
      <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
        {rows.map((row) => {
          const when = clinicTimeLabel(row.deleted_at, timezone, locale === "ar");
          const who = row.deleted_by?.name ?? t("treasury.unknownUser", "Unknown");
          const detail = row.patient_name?.trim() || row.description?.trim() || "—";
          return (
            <li key={`${row.kind}-${row.id}`} className="space-y-1 px-3 py-2 text-sm">
              <p className="text-gray-800 dark:text-gray-100">
                {t(`treasury.kinds.${row.kind}`, row.kind)}
                <span className="text-gray-400"> · </span>
                {methodLabel(row.method, getLabel)}
                <span className="text-gray-400"> · </span>
                {detail}
              </p>
              <p
                data-testid="deleted-amount"
                className="font-mono text-gray-400 line-through dark:text-gray-500"
              >
                {format(row.amount)}
              </p>
              <p className="text-gray-500 dark:text-gray-400">
                {t("treasury.deletedByAt", "Deleted by {name} at {time}")
                  .replace("{name}", who)
                  .replace("{time}", when)}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
