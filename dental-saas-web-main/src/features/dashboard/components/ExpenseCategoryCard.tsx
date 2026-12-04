"use client";

import React, { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { DateRange, ExpenseBreakdownData } from "@/types";
import { dashboardApi } from "../api/dashboardApi";
import { DateRangeDropdown } from "./DateRangeDropdown";
import { useLocale } from "@/hooks";
import ToothSpinner from "@/components/common/ToothSpinner";
import { useClinicChartColors } from "@/features/clinic/theme/useClinicChartColors";
import {
  EXPENSE_BREAKDOWN_CHART_COLORS,
  EXPENSE_BREAKDOWN_CHART_KEYS,
  expenseBreakdownChartSeries,
  expenseBreakdownChartTotal,
} from "../utils/expenseBreakdownForChart";

const ReactApexChart = dynamic(() => import("react-apexcharts"), {
  ssr: false,
  loading: () => (
    <div className="h-72 flex items-center justify-center bg-gray-50 dark:bg-gray-800/40 rounded-lg">
      <ToothSpinner size={32} />
    </div>
  ),
});

export const ExpenseCategoryCard: React.FC = () => {
  const { t, locale, formatCurrency } = useLocale();
  const { themeId, colors: themeColors } = useClinicChartColors();
  const [range, setRange] = useState<DateRange>("this_month");
  const [data, setData] = useState<ExpenseBreakdownData | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchData = useCallback(async (selectedRange: DateRange) => {
    setIsLoading(true);
    try {
      const res = await dashboardApi.getExpenseBreakdown(selectedRange);
      setData(res);
    } catch (err) {
      console.error("Failed to fetch expense breakdown:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData(range);
  }, [range, fetchData]);

  const series = data ? expenseBreakdownChartSeries(data) : EXPENSE_BREAKDOWN_CHART_KEYS.map(() => 0);

  const expenseCategoryDefaults: Record<(typeof EXPENSE_BREAKDOWN_CHART_KEYS)[number], string> = {
    electricity: "Electricity",
    internet: "Internet",
    rent: "Rent",
    water: "Water",
    salary: "Salaries",
    lab: "Labs",
    other: "Other",
  };

  const labels = EXPENSE_BREAKDOWN_CHART_KEYS.map((key) =>
    t(`expenses.categories.${key}`, expenseCategoryDefaults[key])
  );

  const total = data ? expenseBreakdownChartTotal(data) : 0;

  const chartOptions: ApexCharts.ApexOptions = {
    chart: {
      type: "donut",
      fontFamily: "inherit",
      background: "transparent",
    },
    labels,
    colors: themeColors ?? EXPENSE_BREAKDOWN_CHART_COLORS,
    legend: {
      position: "bottom",
      labels: { colors: "#6b7280" },
      fontSize: "12px",
    },
    dataLabels: { enabled: false },
    plotOptions: {
      pie: {
        donut: {
          size: "72%",
          labels: {
            show: true,
            total: {
              show: true,
              label: t("financial.totalExpenses", "Total Expenses"),
              fontSize: "12px",
              color: "#9ca3af",
              formatter: () => formatCurrency(total),
            },
          },
        },
      },
    },
    tooltip: {
      theme: "light",
      y: {
        formatter: (val: number) => formatCurrency(val),
      },
    },
  };

  return (
    <div className="p-5 bg-white border border-gray-100 rounded-xl shadow-xs dark:border-gray-800 dark:bg-gray-800/40 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-base font-bold text-gray-900 dark:text-white">
            {t("financial.chartExpenseTitle", "Expense Category Breakdown")}
          </h3>
          <DateRangeDropdown value={range} onChange={setRange} disabled={isLoading} />
        </div>
        <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
          {t("financial.chartExpenseSubtitle", "Bills logged by operational category")}
        </p>

        <div className="h-72 flex items-center justify-center">
          {isLoading ? (
            <div className="w-full h-full flex items-center justify-center bg-gray-50 dark:bg-gray-800/40 rounded-lg">
              <ToothSpinner size={32} />
            </div>
          ) : total > 0 ? (
            <ReactApexChart key={`${themeId}-${locale}`} options={chartOptions} series={series} type="donut" height="100%" width="100%" />
          ) : (
            <div className="text-xs text-gray-400 text-center py-10">
              {t("financial.noExpensesRecorded", "No expenses recorded for this range.")}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
