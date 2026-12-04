"use client";

import React, { useCallback, useEffect, useState } from "react";
import { DataTable, Column } from "@/components/common/DataTable";
import { ErrorState } from "@/components/common/ErrorState";
import { RoleGate } from "@/components/auth/RoleGate";
import { useEnumLabels, useLocale } from "@/hooks";
import { ApiError } from "@/lib/api";
import { PaginationMeta, Refund } from "@/types";
import { refundsApi } from "@/features/refunds/api/refundsApi";
import { RefundTypeBadge } from "@/features/refunds/components/RefundTypeBadge";

interface PatientRefundsTabProps {
  patientId: string;
  onOpenInvoice?: (invoiceId: string) => void;
}

export const PatientRefundsTab: React.FC<PatientRefundsTabProps> = ({ patientId, onOpenInvoice }) => {
  const { t, formatCurrency, formatDateTime } = useLocale();
  const { getLabel } = useEnumLabels();

  const [refunds, setRefunds] = useState<Refund[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [summary, setSummary] = useState({ total_amount: 0, total_count: 0 });
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(15);
  const [isLoading, setIsLoading] = useState(true);
  const [errorState, setErrorState] = useState<{ message: string; statusCode?: number } | null>(null);

  const fetchRefunds = useCallback(async () => {
    setIsLoading(true);
    setErrorState(null);
    try {
      const result = await refundsApi.getRefunds({
        patient_id: patientId,
        page,
        per_page: perPage,
      });
      setRefunds(result.items);
      setMeta(result.meta);
      setSummary({
        total_amount: result.summary.total_amount,
        total_count: result.summary.total_count,
      });
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setErrorState({ message: err.message, statusCode: err.status });
      } else {
        setErrorState({ message: t("refunds.loadError", "Failed to load refunds.") });
      }
    } finally {
      setIsLoading(false);
    }
  }, [patientId, page, perPage, t]);

  useEffect(() => {
    void fetchRefunds();
  }, [fetchRefunds]);

  const columns: Column<Refund>[] = [
    {
      header: t("refunds.date", "Date"),
      cell: (row) => <span className="text-xs text-gray-500">{formatDateTime(row.refunded_at)}</span>,
    },
    {
      header: t("refunds.invoiceNumber", "Invoice"),
      cell: (row) =>
        onOpenInvoice ? (
          <button
            type="button"
            onClick={() => onOpenInvoice(row.invoice_id)}
            className="font-mono text-sm font-medium text-brand-500 hover:text-brand-600 dark:text-brand-400 dark:hover:text-brand-300"
          >
            #{row.invoice_id.slice(0, 8)}
          </button>
        ) : (
          <span className="font-mono text-sm">#{row.invoice_id.slice(0, 8)}</span>
        ),
    },
    {
      header: t("refunds.treatment", "Treatment"),
      cell: (row) => (
        <span className="text-sm text-gray-600 dark:text-gray-300">{row.invoice?.treatment_name || "—"}</span>
      ),
    },
    {
      header: t("refunds.amount", "Refund amount"),
      cell: (row) => (
        <span className="font-mono text-sm font-semibold text-gray-900 dark:text-white">
          {formatCurrency(Math.max(0, Number(row.amount) || 0))}
        </span>
      ),
    },
    {
      header: t("refunds.type", "Refund type"),
      cell: (row) => <RefundTypeBadge type={row.type} />,
    },
    {
      header: t("refunds.method", "Refund method"),
      cell: (row) => <span className="text-sm">{getLabel("paymentMethod", row.method) || row.method}</span>,
    },
    {
      header: t("refunds.reason", "Reason"),
      cell: (row) => {
        const label = getLabel("refundReason", row.reason_code) || row.reason_code;
        if (row.reason_code !== "other" || !row.reason_note) {
          return <span className="text-sm">{label}</span>;
        }
        return (
          <span className="text-sm" title={row.reason_note}>
            {label}: {row.reason_note}
          </span>
        );
      },
    },
    {
      header: t("refunds.performedBy", "Performed by"),
      cell: (row) => (
        <span className="text-sm">{row.refunded_by_user?.name || t("common.staffMember", "Clinic Staff")}</span>
      ),
    },
  ];

  return (
    <RoleGate
      permission="invoice:refund"
      fallback={
        <ErrorState
          statusCode={403}
          title={t("refunds.restrictedTitle", "Refunds access restricted")}
          message={t(
            "refunds.restrictedDescription",
            "Only the clinic owner and doctors can view refunds."
          )}
        />
      }
    >
      <div className="space-y-4">
        <div>
          <h2 className="text-base font-semibold text-gray-900 dark:text-white">
            {t("patientProfile.refunds", "Refunds")}
          </h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {t(
              "patientProfile.refundsSubtitle",
              "Refunds issued on this patient's invoices."
            )}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-sm border border-gray-200 bg-white p-4 shadow-xs dark:border-gray-800 dark:bg-gray-900">
            <span className="mb-1 block text-xs font-semibold uppercase text-gray-500">
              {t("refunds.totalRefunded", "Total refunded")}
            </span>
            <span className="font-mono text-xl font-bold text-gray-900 dark:text-white">
              {formatCurrency(summary.total_amount)}
            </span>
          </div>
          <div className="rounded-sm border border-gray-200 bg-white p-4 shadow-xs dark:border-gray-800 dark:bg-gray-900">
            <span className="mb-1 block text-xs font-semibold uppercase text-gray-500">
              {t("refunds.operationsCount", "Operations")}
            </span>
            <span className="font-mono text-xl font-bold text-gray-900 dark:text-white">{summary.total_count}</span>
          </div>
        </div>

        {errorState ? (
          <ErrorState message={errorState.message} statusCode={errorState.statusCode} onRetry={fetchRefunds} />
        ) : (
          <DataTable
            columns={columns}
            data={refunds}
            meta={meta}
            isLoading={isLoading}
            onPageChange={setPage}
            onPerPageChange={(num) => {
              setPerPage(num);
              setPage(1);
            }}
            emptyTitle={t("patientProfile.refundsEmptyTitle", "No refunds for this patient")}
            emptyDescription={t(
              "patientProfile.refundsEmptyDescription",
              "Refunds recorded against this patient's invoices will appear here."
            )}
          />
        )}
      </div>
    </RoleGate>
  );
};
