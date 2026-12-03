"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable, Column } from "@/components/common/DataTable";
import { ErrorState } from "@/components/common/ErrorState";
import { DateFilter } from "@/components/common/DateFilter";
import { TableFilterButton, TableSearch, TableToolbar } from "@/components/common/TableToolbar";
import { RoleGate } from "@/components/auth/RoleGate";
import { useEnumLabels, useLocale, useTableFilters } from "@/hooks";
import { ApiError } from "@/lib/api";
import { ALL_PAYMENT_METHODS, PaginationMeta, Refund } from "@/types";
import { refundsApi } from "@/features/refunds/api/refundsApi";
import { REFUND_REASON_CODES } from "@/features/refunds/constants/refundReasons";
import { RefundTypeBadge } from "@/features/refunds/components/RefundTypeBadge";
import { SearchIcon } from "@/icons";

export function RefundsList() {
  const { t, formatCurrency, formatDateTime } = useLocale();
  const { getLabel, getOptions } = useEnumLabels();
  const router = useRouter();

  const reasonOptions = getOptions("refundReason", REFUND_REASON_CODES);
  const methodOptions = getOptions("paymentMethod", ALL_PAYMENT_METHODS);

  const { filters, setFilter, resetFilters } = useTableFilters({
    search: "",
    reason_code: "",
    method: "",
    refunded_by: "",
    date_from: "",
    date_to: "",
    page: 1,
    per_page: 15,
  });

  const [searchInput, setSearchInput] = useState(filters.search);
  const [refunds, setRefunds] = useState<Refund[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [summary, setSummary] = useState({ total_amount: 0, total_count: 0, performers: [] as Array<{ id: string; name: string }> });
  const [isLoading, setIsLoading] = useState(true);
  const [errorState, setErrorState] = useState<{ message: string; statusCode?: number } | null>(null);

  useEffect(() => {
    setSearchInput(filters.search);
  }, [filters.search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput !== filters.search) {
        setFilter("search", searchInput);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, filters.search, setFilter]);

  const fetchRefunds = useCallback(async () => {
    setIsLoading(true);
    setErrorState(null);
    try {
      const result = await refundsApi.getRefunds({
        page: filters.page,
        per_page: filters.per_page,
        search: filters.search || undefined,
        reason_code: filters.reason_code || undefined,
        method: filters.method || undefined,
        refunded_by: filters.refunded_by || undefined,
        date_from: filters.date_from || undefined,
        date_to: filters.date_to || undefined,
      });
      setRefunds(result.items);
      setMeta(result.meta);
      setSummary(result.summary);
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setErrorState({ message: err.message, statusCode: err.status });
      } else {
        setErrorState({ message: t("refunds.loadError", "Failed to load refunds.") });
      }
    } finally {
      setIsLoading(false);
    }
  }, [filters.page, filters.per_page, filters.search, filters.reason_code, filters.method, filters.refunded_by, filters.date_from, filters.date_to, t]);

  useEffect(() => {
    fetchRefunds();
  }, [fetchRefunds]);

  const columns: Column<Refund>[] = [
    {
      header: t("refunds.date", "Date"),
      cell: (row) => (
        <span className="text-xs text-gray-500">{formatDateTime(row.refunded_at)}</span>
      ),
    },
    {
      header: t("refunds.invoiceNumber", "Invoice"),
      cell: (row) => (
        <Link
          href={`/invoices/${row.invoice_id}`}
          className="font-mono text-sm font-medium text-brand-500 hover:text-brand-600"
        >
          #{row.invoice_id.slice(0, 8)}
        </Link>
      ),
    },
    {
      header: t("refunds.patient", "Patient"),
      cell: (row) => (
        <span className="text-sm text-gray-800 dark:text-white">
          {row.invoice?.patient_name || row.invoice?.patient_id || "—"}
        </span>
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
      cell: (row) => (
        <span className="text-sm">{getLabel("paymentMethod", row.method) || row.method}</span>
      ),
    },
    {
      header: t("refunds.reason", "Reason"),
      cell: (row) => {
        const label = getLabel("refundReason", row.reason_code) || row.reason_code;
        if (row.reason_code !== "other" || !row.reason_note) {
          return <span className="text-sm">{label}</span>;
        }
        const truncated = row.reason_note.length > 48 ? `${row.reason_note.slice(0, 48)}…` : row.reason_note;
        return (
          <span className="text-sm" title={row.reason_note}>
            {label}: {truncated}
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

  const hasActiveFilters = Boolean(
    filters.search || filters.reason_code || filters.method || filters.refunded_by || filters.date_from || filters.date_to
  );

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
    <div className="space-y-6">
      <p className="text-sm text-gray-500 dark:text-gray-400">
        {t("refunds.pageSubtitle", "Partial and full refunds issued against invoices. Records cannot be edited or deleted.")}
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="p-4 rounded-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xs">
          <span className="text-xs font-semibold text-gray-500 uppercase block mb-1">
            {t("refunds.totalRefunded", "Total refunded")}
          </span>
          <span className="text-xl font-bold font-mono text-gray-900 dark:text-white">
            {formatCurrency(summary.total_amount)}
          </span>
        </div>
        <div className="p-4 rounded-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xs">
          <span className="text-xs font-semibold text-gray-500 uppercase block mb-1">
            {t("refunds.operationsCount", "Operations")}
          </span>
          <span className="text-xl font-bold font-mono text-brand-600 dark:text-brand-400">
            {summary.total_count}
          </span>
        </div>
      </div>

      {errorState && (
        <ErrorState message={errorState.message} statusCode={errorState.statusCode} onRetry={fetchRefunds} />
      )}

      {!errorState && (
        <DataTable
          columns={columns}
          data={refunds}
          meta={meta}
          isLoading={isLoading}
          toolbar={
            <TableToolbar
              actions={
                hasActiveFilters ? (
                  <TableFilterButton onClick={resetFilters}>
                    {t("common.clearFilters", "Clear Filters")}
                  </TableFilterButton>
                ) : null
              }
            >
              <TableSearch
                value={searchInput}
                onChange={setSearchInput}
                onClear={() => {
                  setSearchInput("");
                  setFilter("search", "");
                }}
                placeholder={t("refunds.searchPlaceholder", "Search by patient name or invoice number...")}
                icon={<SearchIcon className="w-4 h-4 fill-current" />}
              />
              <select
                value={filters.reason_code}
                onChange={(e) => setFilter("reason_code", e.target.value)}
                className="h-10 min-w-[160px] rounded-[10px] border border-gray-200 bg-surface px-3 text-sm text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
              >
                <option value="">{t("refunds.allReasons", "All reasons")}</option>
                {reasonOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <select
                value={filters.method}
                onChange={(e) => setFilter("method", e.target.value)}
                className="h-10 min-w-[140px] rounded-[10px] border border-gray-200 bg-surface px-3 text-sm text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
              >
                <option value="">{t("refunds.allMethods", "All methods")}</option>
                {methodOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <select
                value={filters.refunded_by}
                onChange={(e) => setFilter("refunded_by", e.target.value)}
                className="h-10 min-w-[140px] rounded-[10px] border border-gray-200 bg-surface px-3 text-sm text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
              >
                <option value="">{t("refunds.allStaff", "All staff")}</option>
                {summary.performers.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.name}
                  </option>
                ))}
              </select>
              <DateFilter
                id="refund-date-from"
                showLabel={false}
                label={t("common.dateFrom", "Date From")}
                value={String(filters.date_from || "")}
                onChange={(value) => setFilter("date_from", value)}
                inputClassName="h-10 w-full cursor-pointer rounded-[10px] border border-gray-200 bg-surface px-3 pe-8 text-sm text-gray-700 sm:w-44 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
              />
              <DateFilter
                id="refund-date-to"
                showLabel={false}
                label={t("common.dateTo", "Date To")}
                value={String(filters.date_to || "")}
                onChange={(value) => setFilter("date_to", value)}
                inputClassName="h-10 w-full cursor-pointer rounded-[10px] border border-gray-200 bg-surface px-3 pe-8 text-sm text-gray-700 sm:w-44 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
              />
            </TableToolbar>
          }
          onRowClick={(row) => router.push(`/invoices/${row.invoice_id}`)}
          onPageChange={(page) => setFilter("page", page)}
          onPerPageChange={(num) => setFilter("per_page", num)}
          emptyTitle={t("refunds.emptyTitle", "No refunds found")}
          emptyDescription={
            hasActiveFilters
              ? t("refunds.emptyFilterDescription", "No refunds match the selected filters.")
              : t("refunds.emptyDescription", "Refunds issued against invoice items will appear here.")
          }
        />
      )}
    </div>
    </RoleGate>
  );
}
