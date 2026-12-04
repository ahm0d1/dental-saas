"use client";

import React from "react";
import { useLocale } from "@/hooks";
import type { Invoice } from "@/types";

interface InvoiceRefundDueAlertProps {
  invoice: Pick<Invoice, "has_refund_due" | "refund_due">;
}

export const InvoiceRefundDueAlert: React.FC<InvoiceRefundDueAlertProps> = ({ invoice }) => {
  const { t, formatCurrency } = useLocale();

  if (!invoice.has_refund_due) {
    return null;
  }

  const amountLabel = formatCurrency(Math.max(0, Number(invoice.refund_due) || 0));
  const message = t(
    "invoices.refundDueMessage",
    "The patient paid more than this invoice now allows. Refund {{amount}} to the patient."
  ).replace("{{amount}}", amountLabel);

  return (
    <div
      className="rounded-lg border border-amber-200 dark:border-amber-900/40 bg-amber-50 dark:bg-amber-950/20 p-4"
      role="alert"
    >
      <p className="text-sm font-semibold text-amber-900 dark:text-amber-100">
        {t("invoices.refundDueTitle", "Refund due")}
      </p>
      <p className="text-sm text-amber-800 dark:text-amber-300 mt-1">{message}</p>
    </div>
  );
};
