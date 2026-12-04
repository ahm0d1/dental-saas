"use client";

import React, { useCallback, useEffect, useState } from "react";
import { FinancialAnalyticsData } from "@/types";
import { dashboardApi } from "../api/dashboardApi";
import { ApiError } from "@/lib/api";
import { ErrorState } from "@/components/common/ErrorState";
import { IncomeExpenseCard } from "./IncomeExpenseCard";
import { PatientsCard } from "./PatientsCard";
import { CashflowCard } from "./CashflowCard";
import { ExpenseCategoryCard } from "./ExpenseCategoryCard";
import { InvoiceStatusCard } from "./InvoiceStatusCard";
import { RefundBreakdownCard } from "./RefundBreakdownCard";
import { useLocale } from "@/hooks";

export const OwnerFinancialAnalyticsTab: React.FC = () => {
  const { t, formatCurrency } = useLocale();
  const [data, setData] = useState<FinancialAnalyticsData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorState, setErrorState] = useState<{ message: string; statusCode?: number } | null>(null);

  const fetchAnalytics = useCallback(async () => {
    setIsLoading(true);
    setErrorState(null);

    try {
      const resData = await dashboardApi.getFinancialAnalytics();
      setData(resData);
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setErrorState({ message: err.message, statusCode: err.status });
      } else {
        setErrorState({
          message: err instanceof Error ? err.message : "Failed to load financial analytics",
        });
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  if (isLoading && !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-32 bg-gray-200 dark:bg-gray-800 rounded-xl" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-gray-200 dark:bg-gray-800 rounded-lg" />
          ))}
        </div>
      </div>
    );
  }

  if (errorState) {
    return <ErrorState message={errorState.message} statusCode={errorState.statusCode} onRetry={fetchAnalytics} />;
  }

  if (!data) return null;

  const netCollected =
    data.kpis.net_collected_mtd ??
    data.kpis.total_collected_mtd - (data.kpis.total_refunded_mtd || 0);
  const expenses = data.kpis.total_expenses_mtd || 0;
  const netCashFlow = data.kpis.net_profit_mtd ?? netCollected - expenses;
  const outstanding = data.kpis.outstanding_performed_all_time || 0;

  const cardClass =
    "p-4 rounded-xl bg-white dark:bg-gray-800/40 border border-gray-100 dark:border-gray-800";
  const labelClass = "text-[10px] font-bold uppercase tracking-wider text-gray-500";
  const hintClass = "text-xs text-gray-400 mt-1";

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className={cardClass}>
          <span className={labelClass}>{t("financial.netCollected", "Net collected")}</span>
          <p className="text-xl font-bold font-mono text-gray-900 dark:text-white mt-1">
            {formatCurrency(netCollected)}
          </p>
          <p className={hintClass}>
            {t("financial.netCollectedHint", "Payments received minus refunds")}
          </p>
        </div>
        <div className={cardClass}>
          <span className={labelClass}>{t("financial.expenses", "Expenses")}</span>
          <p className="text-xl font-bold font-mono text-gray-900 dark:text-white mt-1">
            {formatCurrency(expenses)}
          </p>
        </div>
        <div className={cardClass}>
          <span className={labelClass}>{t("financial.netCashFlow", "Net cash flow")}</span>
          <p
            className={`text-xl font-bold font-mono mt-1 ${
              netCashFlow < 0
                ? "text-rose-600 dark:text-rose-400"
                : "text-gray-900 dark:text-white"
            }`}
          >
            {formatCurrency(netCashFlow)}
          </p>
          <p className={hintClass}>
            {t("financial.netCashFlowHint", "Net collected minus expenses")}
          </p>
        </div>
        <div className={cardClass}>
          <div className="flex items-center justify-between gap-2">
            <span className={labelClass}>{t("financial.outstanding", "Outstanding")}</span>
            <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
              {t("financial.outstandingAllTime", "All-time")}
            </span>
          </div>
          <p className="text-xl font-bold font-mono text-gray-900 dark:text-white mt-1">
            {formatCurrency(outstanding)}
          </p>
          <p className={hintClass}>
            {t("financial.outstandingHint", "What patients still owe you.")}
          </p>
        </div>
      </div>

      {/* Analytics Cards Row 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <IncomeExpenseCard />
        <PatientsCard />
      </div>

      {/* Cashflow Card */}
      <CashflowCard />

      {/* Donut Charts Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ExpenseCategoryCard />
        <InvoiceStatusCard />
        <RefundBreakdownCard />
      </div>
    </div>
  );
};
