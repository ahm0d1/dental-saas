"use client";

import React from "react";
import dynamic from "next/dynamic";
import { useLocale } from "@/hooks";
import { FinancialAnalyticsData } from "@/types";
import ToothSpinner from "@/components/common/ToothSpinner";
import { useClinicChartColors } from "@/features/clinic/theme/useClinicChartColors";
import {
  EXPENSE_BREAKDOWN_CHART_COLORS,
  EXPENSE_BREAKDOWN_CHART_KEYS,
  expenseBreakdownChartSeries,
  expenseBreakdownChartTotal,
} from "../utils/expenseBreakdownForChart";

// Dynamically import ReactApexChart to prevent SSR hydration errors
const ReactApexChart = dynamic(() => import("react-apexcharts"), {
  ssr: false,
  loading: () => (
    <div className="h-64 flex items-center justify-center bg-gray-50 dark:bg-gray-800/40 rounded-lg">
      <ToothSpinner size={32} />
    </div>
  ),
});

interface FinancialChartsSectionProps {
  data: FinancialAnalyticsData;
}

export const FinancialChartsSection: React.FC<FinancialChartsSectionProps> = ({ data }) => {
  const { t, locale, formatCurrency } = useLocale();
  const { themeId, colors: themeColors } = useClinicChartColors();

  // Expense Category Donut Chart Options
  const expenseCatData = data.expenses_breakdown_mtd;
  const expenseSeries = expenseBreakdownChartSeries(expenseCatData);
  const expenseBreakdownTotal = expenseBreakdownChartTotal(expenseCatData);

  const expenseCategoryDefaults: Record<(typeof EXPENSE_BREAKDOWN_CHART_KEYS)[number], string> = {
    electricity: "Electricity",
    internet: "Internet",
    rent: "Rent",
    water: "Water",
    salary: "Salaries",
    lab: "Labs",
    other: "Other",
  };

  const expenseLabels = EXPENSE_BREAKDOWN_CHART_KEYS.map((key) =>
    t(`expenses.categories.${key}`, expenseCategoryDefaults[key])
  );

  const expenseOptions: ApexCharts.ApexOptions = {
    chart: {
      type: "donut",
      fontFamily: "inherit",
      background: "transparent",
    },
    labels: expenseLabels,
    colors: themeColors ?? EXPENSE_BREAKDOWN_CHART_COLORS,
    legend: {
      position: "bottom",
      labels: { colors: "#6b7280" },
    },
    dataLabels: { enabled: false },
    plotOptions: {
      pie: {
        donut: {
          size: "70%",
          labels: {
            show: true,
            total: {
              show: true,
              label: t("financial.totalExpenses", "Total Expenses"),
              formatter: () => formatCurrency(expenseBreakdownTotal),
            },
          },
        },
      },
    },
    tooltip: {
      theme: "dark",
      y: {
        formatter: (val: number) => `$${val.toLocaleString()}`,
      },
    },
  };

  // 3. Invoice Status Donut Chart Options
  const invSummary = data.invoices_summary_mtd;
  const statusSeries = [
    invSummary.paid_invoices || 0,
    invSummary.partially_paid_invoices || 0,
    invSummary.unpaid_invoices || 0,
    invSummary.refunded_invoices || 0,
  ];

  const statusLabels = [
    t("enums.invoiceStatus.paid", "Paid"),
    t("enums.invoiceStatus.partial", "Partially Paid"),
    t("enums.invoiceStatus.unpaid", "Unpaid"),
    t("enums.invoiceStatus.refunded", "Refunded"),
  ];

  const statusOptions: ApexCharts.ApexOptions = {
    chart: {
      type: "donut",
      fontFamily: "inherit",
      background: "transparent",
    },
    labels: statusLabels,
    colors: ["#10b981", "#f59e0b", "#ef4444", "#8b5cf6"],
    legend: {
      position: "bottom",
      labels: { colors: "#6b7280" },
    },
    dataLabels: { enabled: false },
    plotOptions: {
      pie: {
        donut: {
          size: "70%",
          labels: {
            show: true,
            total: {
              show: true,
              label: t("financial.totalInvoices", "Invoices"),
              formatter: () => `${invSummary.total_invoices}`,
            },
          },
        },
      },
    },
    tooltip: {
      theme: "dark",
      y: {
        formatter: (val: number) => `${val} ${t("invoices.invoicesCount", "invoices")}`,
      },
    },
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
      {/* Chart 1: Expenses Breakdown Donut */}
      <div className="p-5 bg-white border border-gray-100 rounded-xl shadow-xs dark:border-gray-800 dark:bg-gray-800/40">
        <h3 className="text-base font-bold text-gray-900 dark:text-white mb-1">
          {t("financial.chartExpenseTitle", "Expense Category Breakdown")}
        </h3>
        <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
          {t("financial.chartExpenseSubtitle", "Bills logged this month (MTD)")}
        </p>
        <div className="h-56 flex items-center justify-center">
          {expenseBreakdownTotal > 0 ? (
            <ReactApexChart key={`${themeId}-${locale}`} options={expenseOptions} series={expenseSeries} type="donut" height="100%" />
          ) : (
            <div className="text-xs text-gray-400 text-center py-10">
              {t("expenses.noExpensesYet", "No expenses recorded this month yet.")}
            </div>
          )}
        </div>
      </div>

      {/* Chart 2: Invoice Status Breakdown Donut */}
      <div className="p-5 bg-white border border-gray-100 rounded-xl shadow-xs dark:border-gray-800 dark:bg-gray-800/40">
        <h3 className="text-base font-bold text-gray-900 dark:text-white mb-1">
          {t("financial.chartStatusTitle", "Invoice Status Distribution")}
        </h3>
        <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
          {t("financial.chartStatusSubtitle", "Invoices created this month (MTD)")}
        </p>
        <div className="h-56 flex items-center justify-center">
          {statusSeries.reduce((a, b) => a + b, 0) > 0 ? (
            <ReactApexChart options={statusOptions} series={statusSeries} type="donut" height="100%" />
          ) : (
            <div className="text-xs text-gray-400 text-center py-10">
              {t("invoices.noInvoicesMtd", "No invoices created this month yet.")}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
