"use client";

import React from "react";
import { InvoiceStatus } from "@/types";

const toneClasses: Record<InvoiceStatus, string> = {
  paid: "bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-400",
  partial: "bg-blue-light-50 text-brand-600 dark:bg-brand-500/15 dark:text-blue-light-300",
  unpaid: "bg-accent-50 text-accent-800 dark:bg-accent-500/15 dark:text-accent-400",
  cancelled: "bg-gray-100 text-gray-500 dark:bg-white/5 dark:text-gray-400",
  refunded: "bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300",
};

const baseTone =
  "bg-warm-100 text-orange-800 dark:bg-warm-100/10 dark:text-orange-300";

type InvoiceStatusBadgeProps = {
  status: InvoiceStatus;
  children: React.ReactNode;
};

export function InvoiceStatusBadge({ status, children }: InvoiceStatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium leading-5 ${toneClasses[status] ?? baseTone}`}
    >
      {children}
    </span>
  );
}

/** @deprecated Use InvoiceStatusBadge — kept for gradual migration */
export function invoiceStatusToBadgeColor(
  status: InvoiceStatus
): "success" | "warning" | "error" | "light" {
  switch (status) {
    case "paid":
      return "success";
    case "partial":
      return "warning";
    case "unpaid":
      return "error";
    case "cancelled":
      return "light";
    case "refunded":
      return "light";
    default:
      return "light";
  }
}
