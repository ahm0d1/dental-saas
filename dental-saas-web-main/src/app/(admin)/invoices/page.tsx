"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { DataTable, Column } from "@/components/common/DataTable";
import { ErrorState } from "@/components/common/ErrorState";
import { TableSkeleton } from "@/components/common/LoadingSkeleton";
import { InvoiceStatusBadge } from "@/components/common/InvoiceStatusBadge";
import { PersonCell } from "@/components/common/PersonCell";
import { DateFilter } from "@/components/common/DateFilter";
import { TableFilterButton, TableSearch, TableToolbar } from "@/components/common/TableToolbar";
import { TableIconButton } from "@/components/common/TableIconButton";
import { RoleGate } from "@/components/auth/RoleGate";
import { useEnumLabels, useLocale, usePermissions, useTableFilters } from "@/hooks";
import { ApiError } from "@/lib/api";
import { InvoiceListItem, PaginationMeta } from "@/types";
import { invoicesApi } from "@/features/invoices/api/invoicesApi";
import { InvoiceDeleteModal } from "@/features/invoices/components/InvoiceDeleteModal";
import { PaymentFormModal } from "@/features/payments/components/PaymentFormModal";
import { EyeIcon, TrashBinIcon, DocsIcon, SearchIcon } from "@/icons";
import { SelectMenu } from "@/components/form/SelectMenu";

function InvoicesPageContent() {
  const { t, formatCurrency, formatDate } = useLocale();
  const { getLabel, getOptions } = useEnumLabels();
  const { canDeleteInvoice } = usePermissions();

  const statusOptions = getOptions("invoiceStatus", [
    "unpaid",
    "partial",
    "paid",
    "cancelled",
    "refunded",
  ] as const);

  const { filters, setFilter, resetFilters } = useTableFilters({
    search: "",
    status: "",
    date_from: "",
    date_to: "",
    patient_id: "",
    page: 1,
    per_page: 15,
  });

  const [searchInput, setSearchInput] = useState(filters.search);

  const [invoices, setInvoices] = useState<InvoiceListItem[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorState, setErrorState] = useState<{ message: string; statusCode?: number } | null>(null);

  // Modals state
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [selectedInvoiceItem, setSelectedInvoiceItem] = useState<InvoiceListItem | null>(null);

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

  const fetchInvoices = useCallback(async (options?: { silent?: boolean }) => {
    if (!options?.silent) {
      setIsLoading(true);
      setErrorState(null);
    }
    try {
      const result = await invoicesApi.getInvoices({
        page: filters.page,
        per_page: filters.per_page,
        status: filters.status || undefined,
        date_from: filters.date_from ? new Date(filters.date_from).toISOString() : undefined,
        date_to: filters.date_to ? new Date(filters.date_to).toISOString() : undefined,
        patient_id: filters.patient_id || undefined,
        search: filters.search || undefined,
      });
      setInvoices(result.items);
      setMeta(result.meta);
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setErrorState({ message: err.message, statusCode: err.status });
      } else {
        const msg = err instanceof Error ? err.message : "Failed to load invoices list";
        setErrorState({ message: msg });
      }
    } finally {
      if (!options?.silent) {
        setIsLoading(false);
      }
    }
  }, [filters.page, filters.per_page, filters.status, filters.date_from, filters.date_to, filters.patient_id, filters.search]);

  useEffect(() => {
    fetchInvoices();
  }, [fetchInvoices]);

  const handleOpenDelete = (inv: InvoiceListItem) => {
    setSelectedInvoiceItem(inv);
    setIsDeleteOpen(true);
  };

  const handleOpenRecordPayment = (inv: InvoiceListItem) => {
    setSelectedInvoiceItem(inv);
    setIsPaymentModalOpen(true);
  };

  // Financial metrics
  const totalInvoicedSum = invoices.reduce((acc, i) => {
    if (i.status === "refunded" || i.status === "cancelled") return acc;
    return acc + (Number(i.total_amount) || 0);
  }, 0);
  const totalRemainingSum = invoices.reduce((acc, i) => acc + (Number(i.remaining_amount) || 0), 0);

  const columns: Column<InvoiceListItem>[] = [
    {
      header: t("invoices.invoiceId", "Invoice ID"),
      cell: (inv) => (
        <Link
          href={`/invoices/${inv.id}`}
          dir="ltr"
          className="font-mono text-sm font-medium text-brand-500 hover:text-brand-600 dark:text-blue-light-300 text-start"
        >
          #{inv.id.slice(0, 8)}
        </Link>
      ),
    },
    {
      header: t("invoices.patient", "Patient"),
      cell: (inv) => (
        <PersonCell
          name={inv.patient_name || inv.patient_id}
          href={inv.patient_id ? `/patients/${inv.patient_id}` : undefined}
        />
      ),
    },
    {
      header: t("invoices.totalAmount", "Total Amount"),
      cell: (inv) => (
        <span className="font-mono text-sm text-gray-800 dark:text-white/90">
          {formatCurrency(inv.total_amount)}
        </span>
      ),
    },
    {
      header: t("invoices.remainingAmount", "Remaining"),
      cell: (inv) => (
        <span
          className={`font-mono text-sm ${
            Number(inv.remaining_amount) > 0 ? "text-brand-500 dark:text-blue-light-300" : "text-gray-500"
          }`}
        >
          {formatCurrency(inv.remaining_amount)}
        </span>
      ),
    },
    {
      header: t("common.status", "Status"),
      cell: (inv) => (
        <InvoiceStatusBadge status={inv.status}>
          {getLabel("invoiceStatus", inv.status)}
        </InvoiceStatusBadge>
      ),
    },
    {
      header: t("invoices.createdDate", "Date"),
      cell: (inv) => (
        <span className="text-xs text-gray-500">
          {formatDate(inv.created_at)}
        </span>
      ),
    },
    {
      header: t("common.actions", "Actions"),
      className: "text-end",
      cell: (inv) => {
        const hasRemaining = inv.status !== "refunded" && Number(inv.remaining_amount) > 0;

        return (
          <div className="flex items-center justify-start gap-0.5">
            <TableIconButton
              href={`/invoices/${inv.id}`}
              title={t("common.view", "View Invoice Details")}
              aria-label={t("common.view", "View Invoice Details")}
            >
              <EyeIcon className="w-5 h-5 fill-current" />
            </TableIconButton>

            {hasRemaining && (
              <RoleGate permission="payment:create">
                <TableIconButton
                  variant="primary"
                  onClick={() => handleOpenRecordPayment(inv)}
                  title={t("payments.recordPayment", "Record Payment")}
                  aria-label={t("payments.recordPayment", "Record Payment")}
                >
                  <DocsIcon className="w-6 h-6 fill-current" />
                </TableIconButton>
              </RoleGate>
            )}

            {canDeleteInvoice && (
              <TableIconButton
                variant="danger"
                onClick={() => handleOpenDelete(inv)}
                title={t("common.delete", "Delete Invoice")}
                aria-label={t("common.delete", "Delete Invoice")}
              >
                <TrashBinIcon className="w-5 h-5 fill-current" />
              </TableIconButton>
            )}
          </div>
        );
      },
    },
  ];

  const hasActiveFilters = Boolean(
    filters.search || filters.status || filters.date_from || filters.date_to || filters.patient_id
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
            {t("nav.invoices", "Patient Invoices & Billing")}
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {t("invoices.subtitle", "Create patient invoices, line items, and manage clinic financial billing.")}
          </p>
        </div>
      </div>

      {/* Financial Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xs">
          <span className="text-xs font-semibold text-gray-500 uppercase block mb-1">
            {t("invoices.pageTotalInvoiced", "Page Invoiced Total")}
          </span>
          <span className="text-xl font-bold font-mono text-gray-900 dark:text-white">
            {formatCurrency(totalInvoicedSum)}
          </span>
        </div>

        <div className="p-4 rounded-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xs">
          <span className="text-xs font-semibold text-gray-500 uppercase block mb-1">
            {t("invoices.pageOutstanding", "Page Outstanding Balance")}
          </span>
          <span className="text-xl font-bold font-mono text-brand-500 dark:text-blue-light-300">
            {formatCurrency(totalRemainingSum)}
          </span>
        </div>

        <div className="p-4 rounded-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xs">
          <span className="text-xs font-semibold text-gray-500 uppercase block mb-1">
            {t("invoices.totalCount", "Total Invoices Count")}
          </span>
          <span className="text-xl font-bold font-mono text-brand-600 dark:text-brand-400">
            {meta?.total ?? invoices.length}
          </span>
        </div>
      </div>

      {/* Error State with intelligent 403 / 422 / 500 handling */}
      {errorState && (
        <ErrorState
          message={errorState.message}
          statusCode={errorState.statusCode}
          onRetry={fetchInvoices}
        />
      )}

      {/* Main Invoices Data Table */}
      {!errorState && (
        <DataTable
          columns={columns}
          data={invoices}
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
                placeholder={t("invoices.searchPlaceholder", "Search by invoice number or patient name...")}
                icon={<SearchIcon className="w-4 h-4 fill-current" />}
              />
              <SelectMenu
                value={filters.status}
                onChange={(next) => setFilter("status", next)}
                aria-label={t("common.status", "Status")}
                className="h-10 w-auto min-w-[140px]"
                options={[
                  { value: "", label: t("common.allStatuses", "All Statuses") },
                  ...statusOptions.map((opt) => ({ value: opt.value, label: opt.label })),
                ]}
              />
              <DateFilter
                id="invoice-date-from"
                showLabel={false}
                label={t("common.dateFrom", "Date From")}
                value={String(filters.date_from || "")}
                onChange={(value) => setFilter("date_from", value)}
                inputClassName="h-10 w-full cursor-pointer rounded-[10px] border border-gray-200 bg-surface px-3 pe-8 text-sm text-gray-700 focus:border-brand-400 focus:outline-hidden sm:w-44 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
              />
              <DateFilter
                id="invoice-date-to"
                showLabel={false}
                label={t("common.dateTo", "Date To")}
                value={String(filters.date_to || "")}
                onChange={(value) => setFilter("date_to", value)}
                inputClassName="h-10 w-full cursor-pointer rounded-[10px] border border-gray-200 bg-surface px-3 pe-8 text-sm text-gray-700 focus:border-brand-400 focus:outline-hidden sm:w-44 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
              />
            </TableToolbar>
          }
          onPageChange={(page) => setFilter("page", page)}
          onPerPageChange={(num) => setFilter("per_page", num)}
          emptyTitle={t("invoices.emptyTitle", "No invoices found")}
          emptyDescription={
            hasActiveFilters
              ? t("invoices.emptyFilterDescription", "No invoices match the selected filter criteria.")
              : t("invoices.emptyDescription", "Generate invoices to bill patients for dental treatments and procedures.")
          }
        />
      )}

      {/* Delete Modal */}
      <InvoiceDeleteModal
        isOpen={isDeleteOpen}
        onClose={() => setIsDeleteOpen(false)}
        invoice={selectedInvoiceItem}
        onSuccess={() => void fetchInvoices({ silent: true })}
      />

      {/* Direct Record Payment Modal */}
      <PaymentFormModal
        isOpen={isPaymentModalOpen}
        onClose={() => setIsPaymentModalOpen(false)}
        invoice={selectedInvoiceItem}
        onSuccess={() => void fetchInvoices({ silent: true })}
      />
    </div>
  );
}

export default function InvoicesPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6">
          <TableSkeleton rows={8} columns={7} />
        </div>
      }
    >
      <InvoicesPageContent />
    </Suspense>
  );
}
