"use client";

import React from "react";
import Link from "next/link";
import { Column, DataTable } from "@/components/common/DataTable";
import { clinicTimeLabel } from "@/features/waitlist/utils/clinicDateTime";
import { useEnumLabels, useLocale } from "@/hooks";
import { isPaymentMethod } from "@/types";
import { parsePiasters } from "../money";
import { TreasuryTransaction } from "../types";

interface TreasuryTransactionsProps {
  rows: TreasuryTransaction[];
  timezone: string;
  isLoading: boolean;
  showDeductions?: boolean;
}

function methodLabel(
  method: string | null | undefined,
  getLabel: (type: "paymentMethod", value: string) => string,
): string {
  if (!isPaymentMethod(method)) {
    return "-";
  }
  return getLabel("paymentMethod", method);
}

export function TreasuryTransactions({ rows, timezone, isLoading, showDeductions = false }: TreasuryTransactionsProps) {
  const { t, locale, formatCurrency } = useLocale();
  const isArabic = locale === "ar";
  const { getLabel } = useEnumLabels();
  const format = (value: string) =>
    formatCurrency(value, "EGP", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const columns: Column<TreasuryTransaction>[] = [
    {
      header: t("treasury.time", "Time"),
      cell: (row) => clinicTimeLabel(row.occurred_at, timezone, isArabic) || "—",
    },
    {
      header: t("treasury.kind", "Kind"),
      cell: (row) => t(`treasury.kinds.${row.kind}`, row.kind),
    },
    {
      header: t("treasury.description", "Description"),
      cell: (row) => {
        const subtype =
          row.kind === "refund" && row.subtype
            ? getLabel("refundReason", row.subtype)
            : row.kind === "expense" && row.subtype
              ? t(`expenses.categories.${row.subtype}`, row.subtype)
              : row.kind === "movement" && row.subtype
                ? t(`treasury.movementTypes.${row.subtype}`, row.subtype)
                : null;
        const text = row.description?.trim() || subtype || "—";
        const deduct = showDeductions && row.kind === "payment" ? parsePiasters(row.deduct_amount ?? "") : null;
        if (deduct == null || deduct <= 0 || !row.deduct_amount) return text;
        const reason = row.deduct_reason?.trim();
        return (
          <span>
            {text}
            <span className="mt-1 block text-xs font-medium text-amber-700 dark:text-amber-400">
              {t("treasury.deductOnRow", "Deduct {amount}").replace("{amount}", format(row.deduct_amount))}
              {reason ? ` · ${reason}` : ""}
            </span>
          </span>
        );
      },
    },
    {
      header: t("treasury.patient", "Patient"),
      cell: (row) =>
        row.invoice_id ? (
          <Link href={`/invoices/${row.invoice_id}`} className="text-brand-600 hover:text-brand-700 dark:text-brand-400 dark:hover:text-brand-300">
            {row.patient_name?.trim() || t("treasury.patient", "Patient")}
          </Link>
        ) : (
          "—"
        ),
    },
    {
      header: t("payments.method", "Payment Method"),
      cell: (row) => methodLabel(row.method, getLabel),
    },
    {
      header: t("treasury.inAmount", "In"),
      cell: (row) => (row.direction === "in" ? format(row.amount) : "—"),
    },
    {
      header: t("treasury.outAmount", "Out"),
      cell: (row) => (row.direction === "out" ? format(row.amount) : "—"),
    },
    {
      header: t("treasury.user", "User"),
      cell: (row) => row.user?.name ?? "—",
    },
  ];

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold text-gray-900 dark:text-white">{t("treasury.transactions", "Transactions")}</h2>
      <DataTable
        columns={columns}
        data={rows}
        isLoading={isLoading}
        keyExtractor={(row) => `${row.kind}-${row.id}`}
        emptyTitle={t("treasury.noTransactions", "No transactions for this day.")}
      />
    </section>
  );
}
