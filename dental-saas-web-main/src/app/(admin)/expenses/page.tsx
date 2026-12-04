"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { DataTable, Column } from "@/components/common/DataTable";
import { ErrorState } from "@/components/common/ErrorState";
import { TableSkeleton } from "@/components/common/LoadingSkeleton";
import { useAuth } from "@/context/AuthContext";
import { useCan, useEnumLabels, useLocale, useTableFilters, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import { Expense, ExpenseCategory, PaginationMeta, isPaymentMethod } from "@/types";
import { expenseApi } from "@/features/expenses/api/expenseApi";
import { ExpenseFormModal } from "@/features/expenses/components/ExpenseFormModal";
import { DateFilter } from "@/components/common/DateFilter";
import { EXPENSE_CATEGORY_OPTIONS } from "@/features/expenses/expenseCategories";
import { PlusIcon, TrashBinIcon } from "@/icons";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { SelectMenu } from "@/components/form/SelectMenu";

function expenseMethodLabel(
  method: string | null | undefined,
  labelFor: (value: string) => string,
): string {
  if (!isPaymentMethod(method)) {
    return "-";
  }
  return labelFor(method);
}

function ExpensesPageContent() {
  const { t, formatCurrency, formatDate } = useLocale();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const { getLabel } = useEnumLabels();
  const { toast } = useToast();
  const { user } = useAuth();
  const isOwner = user?.role === "owner";
  const canViewExpenses = useCan("expense:view");
  const canCreateExpense = useCan("expense:create");
  // Without treasury history the API returns the current day only, so dates are not offered.
  const canFilterDates = useCan("treasury:history");

  const { filters, setFilter, resetFilters } = useTableFilters({
    category: "",
    date_from: "",
    date_to: "",
    page: 1,
    per_page: 15,
  });

  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorState, setErrorState] = useState<{ message: string; statusCode?: number } | null>(null);

  const [isAddExpenseOpen, setIsAddExpenseOpen] = useState(false);

  const fetchExpenses = useCallback(async () => {
    if (!canViewExpenses) {
      setExpenses([]);
      setMeta(null);
      setIsLoading(false);
      setErrorState({
        message: t("common.forbiddenMessage", "You do not have permission to perform this action."),
        statusCode: 403,
      });
      return;
    }

    setIsLoading(true);
    setErrorState(null);
    try {
      const result = await expenseApi.getExpenses({
        page: filters.page,
        per_page: filters.per_page,
        category: (filters.category as ExpenseCategory) || undefined,
        date_from: filters.date_from || undefined,
        date_to: filters.date_to || undefined,
      });
      setExpenses(result.items);
      setMeta(result.meta);
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setErrorState({ message: err.message, statusCode: err.status });
      } else {
        const msg = err instanceof Error ? err.message : "Failed to load expenses list";
        setErrorState({ message: msg });
      }
    } finally {
      setIsLoading(false);
    }
  }, [
    canViewExpenses,
    filters.page,
    filters.per_page,
    filters.category,
    filters.date_from,
    filters.date_to,
    t,
  ]);

  useEffect(() => {
    fetchExpenses();
  }, [fetchExpenses]);

  const handleDeleteExpense = async (id: string) => {
    const ok = await confirm({
      title: t("expenses.confirmDelete", "Are you sure you want to delete this expense?"),
      confirmLabel: t("common.delete", "Delete"),
    });
    if (!ok) return;
    try {
      await expenseApi.deleteExpense(id);
      toast.success(t("expenses.deletedSuccess", "Expense deleted."));
      fetchExpenses();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("expenses.failedDelete", "Failed to delete expense."));
    }
  };

  const getCategoryBadge = (category: string) => {
    const option = EXPENSE_CATEGORY_OPTIONS.find((item) => item.value === category);
    const styles: Record<string, string> = {
      electricity: "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300 border-amber-200 dark:border-amber-900/40",
      internet: "bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300 border-blue-200 dark:border-blue-900/40",
      rent: "bg-purple-50 text-purple-700 dark:bg-purple-950/50 dark:text-purple-300 border-purple-200 dark:border-purple-900/40",
      water: "bg-cyan-50 text-cyan-700 dark:bg-cyan-950/50 dark:text-cyan-300 border-cyan-200 dark:border-cyan-900/40",
      salary: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/40",
      lab: "bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300 border-rose-200 dark:border-rose-900/40",
    };
    return {
      label: t(`expenses.categories.${category}`, category),
      bg: styles[category] || "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300 border-gray-200 dark:border-gray-700",
      icon: option?.icon || "📋",
    };
  };

  // Financial metric totals for current page
  const totalExpensesSum = expenses.reduce((acc, exp) => acc + (Number(exp.amount) || 0), 0);

  const columns: Column<Expense>[] = [
    {
      header: t("expenses.date", "Date"),
      cell: (exp) => (
        <span className="text-gray-600 dark:text-gray-300 text-xs sm:text-sm font-medium">
          {formatDate(exp.expense_date)}
        </span>
      ),
    },
    {
      header: t("expenses.category", "Category"),
      cell: (exp) => {
        const badge = getCategoryBadge(exp.category);
        return (
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md border ${badge.bg}`}>
            <span>{badge.icon}</span>
            <span>{badge.label}</span>
          </span>
        );
      },
    },
    {
      header: t("expenses.title", "Title / Description"),
      cell: (exp) => (
        <div>
          <span className="font-semibold text-gray-900 dark:text-white block">
            {exp.title?.trim() || "—"}
          </span>
          {exp.notes && (
            <span className="text-xs text-gray-400 dark:text-gray-500 line-clamp-1">
              {exp.notes}
            </span>
          )}
        </div>
      ),
    },
    {
      header: t("payments.method", "Payment Method"),
      cell: (exp) => (
        <span className="text-sm text-gray-700 dark:text-gray-200">
          {expenseMethodLabel(exp.method, (value) => getLabel("paymentMethod", value))}
        </span>
      ),
    },
    {
      header: t("expenses.amount", "Amount"),
      cell: (exp) => (
        <span className="font-semibold font-mono text-gray-900 dark:text-white">
          {formatCurrency(exp.amount)}
        </span>
      ),
    },
    ...(isOwner
      ? [
          {
            header: t("common.actions", "Actions"),
            className: "text-end",
            cell: (exp: Expense) => (
              <button
                type="button"
                onClick={() => handleDeleteExpense(exp.id)}
                className="rounded-lg p-2 text-rose-600 transition-colors hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/40"
                title={t("common.delete", "Delete")}
                aria-label={t("common.delete", "Delete")}
              >
                <TrashBinIcon className="h-5 w-5 fill-current" />
              </button>
            ),
          } satisfies Column<Expense>,
        ]
      : []),
  ];

  const hasActiveFilters = Boolean(filters.category || filters.date_from || filters.date_to);

  return (
    <div className="space-y-6">
      {confirmDialog}
      {/* Header & Record Expense Button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
            {t("expenses.pageTitle", "Clinic Expenses Log")}
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {t("expenses.pageSubtitle", "Manage logged operational bills, electricity, rent, water, and clinic expenditures.")}
          </p>
          {!canFilterDates && (
            <p data-testid="expenses-today-only" className="mt-1 text-sm font-medium text-gray-700 dark:text-gray-200">
              {t("expenses.todayOnly", "Showing today's expenses only.")}
            </p>
          )}
        </div>

        {canCreateExpense && (
          <button
            onClick={() => setIsAddExpenseOpen(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-brand-600 rounded-md hover:bg-brand-700 shadow-theme-xs transition-colors"
          >
            <PlusIcon className="w-3 h-3 fill-current shrink-0" />
            <span>{t("expenses.recordTitle", "Record Expense")}</span>
          </button>
        )}
      </div>

      {/* Metric Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xs">
          <span className="text-xs font-semibold text-gray-500 uppercase block mb-1">
            {t("expenses.totalLoggedAmount", "Total Logged Expenses")}
          </span>
          <span className="text-2xl font-bold font-mono text-gray-900 dark:text-white">
            {formatCurrency(totalExpensesSum)}
          </span>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xs">
          <span className="text-xs font-semibold text-gray-500 uppercase block mb-1">
            {t("expenses.totalRecordsCount", "Total Expense Records")}
          </span>
          <span className="text-2xl font-bold font-mono text-brand-600 dark:text-brand-400">
            {meta?.total ?? expenses.length}
          </span>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-4 gap-3 p-4 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xs">
        {/* Category Filter */}
        <div>
          <label htmlFor="expense-category-filter" className="text-xs font-semibold text-gray-500 dark:text-gray-400 block mb-1">
            {t("expenses.category", "Category")}
          </label>
          <SelectMenu
            id="expense-category-filter"
            value={filters.category}
            onChange={(next) => setFilter("category", next)}
            className="h-9 text-xs"
            options={[
              { value: "", label: t("expenses.allCategories", "All Categories") },
              ...EXPENSE_CATEGORY_OPTIONS.map((option) => ({
                value: option.value,
                label: `${option.icon} ${t(`expenses.categories.${option.value}`, option.value)}`,
              })),
            ]}
          />
        </div>

        {canFilterDates && (
          <>
            <DateFilter
              id="expense-date-from"
              label={t("common.dateFrom", "Date From")}
              value={String(filters.date_from || "")}
              onChange={(value) => setFilter("date_from", value)}
            />

            <DateFilter
              id="expense-date-to"
              label={t("common.dateTo", "Date To")}
              value={String(filters.date_to || "")}
              onChange={(value) => setFilter("date_to", value)}
            />
          </>
        )}

        {/* Clear Filters Button */}
        <div className="flex items-end">
          {hasActiveFilters && (
            <button
              onClick={resetFilters}
              type="button"
              className="w-full h-9 px-3 text-xs font-medium rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
            >
              {t("common.clearFilters", "Clear Filters")}
            </button>
          )}
        </div>
      </div>

      {/* Error State */}
      {errorState && (
        <ErrorState
          message={errorState.message}
          statusCode={errorState.statusCode}
          onRetry={fetchExpenses}
        />
      )}

      {/* Main Expenses Data Table */}
      {!errorState && (
        <DataTable
          columns={columns}
          data={expenses}
          meta={meta}
          isLoading={isLoading}
          onPageChange={(page) => setFilter("page", page)}
          onPerPageChange={(num) => setFilter("per_page", num)}
          emptyTitle={t("expenses.noExpensesYet", "No expenses logged yet")}
          emptyDescription={
            hasActiveFilters
              ? t("expenses.emptyFilterDescription", "No expenses match the selected filter criteria.")
              : t("expenses.emptyDescription", "Record clinic operational bills like electricity, internet, or rent.")
          }
          emptyActionLabel={canCreateExpense ? t("expenses.recordTitle", "Record Expense") : undefined}
          onEmptyAction={canCreateExpense ? () => setIsAddExpenseOpen(true) : undefined}
        />
      )}

      {/* Add Expense Form Modal */}
      {canCreateExpense && (
        <ExpenseFormModal
          isOpen={isAddExpenseOpen}
          onClose={() => setIsAddExpenseOpen(false)}
          onSuccess={fetchExpenses}
        />
      )}
    </div>
  );
}

export default function ExpensesPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6">
          <TableSkeleton rows={8} columns={4} />
        </div>
      }
    >
      <ExpensesPageContent />
    </Suspense>
  );
}
