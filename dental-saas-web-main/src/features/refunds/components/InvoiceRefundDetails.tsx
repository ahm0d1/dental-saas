"use client";

import React from "react";
import { useEnumLabels, useLocale } from "@/hooks";
import { Invoice, Refund } from "@/types";

function nonNegative(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

function refundTypeLabel(
  t: (key: string, fallback: string) => string,
  refund: Refund
): string {
  if (refund.type === "full") return t("refunds.fullyRefunded", "Fully refunded");
  if (refund.type === "partial") return t("refunds.partiallyRefunded", "Partially refunded");
  return t("refunds.partiallyRefunded", "Partially refunded");
}

export const InvoiceRefundDetails: React.FC<{ invoice: Invoice; printSafe?: boolean }> = ({
  invoice,
  printSafe = false,
}) => {
  const { t, formatCurrency, formatDateTime } = useLocale();
  const { getLabel } = useEnumLabels();
  const refunds = invoice.refunds || [];
  if (refunds.length === 0) return null;

  return (
    <div className="rounded-sm bg-white dark:bg-gray-900 border border-violet-100 dark:border-violet-900/40 shadow-xs p-5 space-y-4">
      <h3 className="text-base font-bold text-gray-900 dark:text-white">
        {t("invoices.refundDetails", "Refund details")}
      </h3>
      {refunds.map((refund: Refund) => {
        const reasonLabel = getLabel("refundReason", refund.reason_code) || refund.reason_code;
        const amount = nonNegative(Number(refund.amount) || 0);

        return (
          <div key={refund.id} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm border-t border-violet-50 dark:border-violet-900/30 pt-3 first:border-t-0 first:pt-0">
            <div>
              <span className="text-xs font-semibold text-gray-400 uppercase block">
                {t("invoices.refundAmount", "Refunded amount")}
              </span>
              <span className="font-mono font-bold text-violet-700 dark:text-violet-300">
                {formatCurrency(amount)}
              </span>
            </div>
            <div>
              <span className="text-xs font-semibold text-gray-400 uppercase block">
                {t("refunds.type", "Refund type")}
              </span>
              <span className="text-gray-800 dark:text-gray-200">{refundTypeLabel(t, refund)}</span>
            </div>
            <div>
              <span className="text-xs font-semibold text-gray-400 uppercase block">
                {t("invoices.refundedOn", "Refunded on")}
              </span>
              <span className="text-gray-800 dark:text-gray-200">{formatDateTime(refund.refunded_at)}</span>
            </div>
            <div>
              <span className="text-xs font-semibold text-gray-400 uppercase block">
                {t("refunds.method", "Refund method")}
              </span>
              <span className="text-gray-800 dark:text-gray-200">
                {getLabel("paymentMethod", refund.method) || refund.method}
              </span>
            </div>
            {!printSafe && (
              <>
                <div className="print:hidden">
                  <span className="text-xs font-semibold text-gray-400 uppercase block">
                    {t("invoices.refundReason", "Reason")}
                  </span>
                  <span className="text-gray-800 dark:text-gray-200">
                    {reasonLabel}
                    {refund.reason_code === "other" && refund.reason_note ? ` — ${refund.reason_note}` : ""}
                  </span>
                </div>
                <div className="print:hidden">
                  <span className="text-xs font-semibold text-gray-400 uppercase block">
                    {t("invoices.refundedBy", "Refunded by")}
                  </span>
                  <span className="text-gray-800 dark:text-gray-200">
                    {refund.refunded_by_user?.name || t("common.staffMember", "Clinic Staff")}
                  </span>
                </div>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
};
