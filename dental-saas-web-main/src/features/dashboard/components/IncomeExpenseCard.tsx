"use client";

import React, { useEffect, useState, useCallback } from "react";
import dynamic from "next/dynamic";
import { DateRange, IncomeExpenseData } from "@/types";
import { dashboardApi } from "../api/dashboardApi";
import { DateRangeDropdown } from "./DateRangeDropdown";
import { useLocale } from "@/hooks";
import ToothSpinner from "@/components/common/ToothSpinner";

const ReactApexChart = dynamic(() => import("react-apexcharts"), {
  ssr: false,
  loading: () => (
    <div className="h-64 flex items-center justify-center bg-gray-50 dark:bg-gray-800/40 rounded-lg">
      <ToothSpinner size={32} />
    </div>
  ),
});

export const IncomeExpenseCard: React.FC = () => {
  const { t, locale, formatCurrency, formatNumber } = useLocale();
  const [range, setRange] = useState<DateRange>("this_month");
  const [data, setData] = useState<IncomeExpenseData | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchData = useCallback(async (selectedRange: DateRange) => {
    setIsLoading(true);
    try {
      const res = await dashboardApi.getIncomeExpense(selectedRange);
      setData(res);
    } catch (err) {
      console.error("Failed to fetch income/expense data:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData(range);
  }, [range, fetchData]);

  const categories = data?.series?.map((s) => s.period) || [];
  const incomeSeriesData = data?.series?.map((s) => s.income) || [];
  const expenseSeriesData = data?.series?.map((s) => s.expenses) || [];
  const netProfit = (data?.total_income || 0) - (data?.total_expenses || 0);

  const chartOptions: ApexCharts.ApexOptions = {
    chart: {
      type: "bar",
      toolbar: { show: false },
      fontFamily: "inherit",
      background: "transparent",
    },
    colors: ["#10B981", "#F59E0B"],
    plotOptions: {
      bar: {
        horizontal: false,
        columnWidth: "50%",
        borderRadius: 4,
        borderRadiusApplication: "end",
      },
    },
    dataLabels: { enabled: false },
    stroke: { show: true, width: 2, colors: ["transparent"] },
    xaxis: {
      categories,
      labels: {
        style: { colors: "#9CA3AF", fontSize: "11px" },
      },
      axisBorder: { show: false },
      axisTicks: { show: false },
    },
    yaxis: {
      opposite: locale === "ar",
      labels: {
        style: { colors: "#9CA3AF", fontSize: "11px" },
        formatter: (val: number) => {
          if (val >= 1000000) {
            const scaled = (val / 1000000).toFixed(1);
            return `${locale === "ar" ? formatNumber(Number(scaled)) : scaled}M`;
          }
          if (val >= 1000) {
            const scaled = (val / 1000).toFixed(val % 1000 === 0 ? 0 : 1);
            return `${locale === "ar" ? formatNumber(Number(scaled)) : scaled}K`;
          }
          return locale === "ar" ? formatNumber(val) : `${val}`;
        },
      },
    },
    legend: { show: false, horizontalAlign: locale === "ar" ? "right" : "left" },
    tooltip: {
      theme: "light",
      y: {
        formatter: (val: number) => formatCurrency(val),
      },
    },
    grid: {
      borderColor: "#E5E7EB20",
      strokeDashArray: 4,
      yaxis: { lines: { show: true } },
      xaxis: { lines: { show: false } },
    },
  };

  const chartSeries = [
    { name: t("financial.netCollected", "Net collected"), data: incomeSeriesData },
    { name: t("financial.expenses", "Expenses"), data: expenseSeriesData },
  ];

  return (
    <div className="p-5 bg-white border border-gray-100 rounded-xl shadow-xs dark:border-gray-800 dark:bg-gray-800/40 flex flex-col justify-between">
      {/* Header */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-base font-bold text-gray-900 dark:text-white">
            {t("financial.incomeExpenseTitle", "Income & Expense")}
          </h3>
          <DateRangeDropdown value={range} onChange={setRange} disabled={isLoading} />
        </div>

        {/* Legend Row */}
        <div className="grid grid-cols-3 gap-4 py-2.5 px-3 bg-gray-50 dark:bg-gray-800/60 rounded-lg mb-4">
          <div>
            <div className="flex items-center gap-1.5 mb-1">
              <span className="w-3 h-1 rounded-full bg-emerald-500 inline-block" />
              <span className="text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                {t("financial.netCollected", "Net collected")}
              </span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-lg font-bold font-mono text-gray-900 dark:text-white">
                {isLoading ? "..." : formatCurrency(data?.total_income || 0)}
              </span>
              {data !== null && (
                <span
                  className={`text-xs font-semibold ${
                    data.income_change_pct >= 0
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                  }`}
                >
                  {data.income_change_pct >= 0 ? "▲" : "▼"} {Math.abs(data.income_change_pct)}%
                </span>
              )}
            </div>
          </div>

          {/* Total Expenses */}
          <div>
            <div className="flex items-center gap-1.5 mb-1">
              <span className="w-3 h-1 rounded-full bg-amber-500 inline-block" />
              <span className="text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                {t("financial.totalExpensesLabel", "TOTAL EXPENSES")}
              </span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-lg font-bold font-mono text-gray-900 dark:text-white">
                {isLoading ? "..." : formatCurrency(data?.total_expenses || 0)}
              </span>
              {data !== null && (
                <span
                  className={`text-xs font-semibold ${
                    data.expense_change_pct > 0
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-emerald-600 dark:text-emerald-400"
                  }`}
                >
                  {data.expense_change_pct >= 0 ? "▲" : "▼"} {Math.abs(data.expense_change_pct)}%
                </span>
              )}
            </div>
          </div>

          <div>
            <span className="text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider block mb-1">
              {t("financial.netProfit", "Net profit")}
            </span>
            <span
              className={`text-lg font-bold font-mono ${
                !isLoading && netProfit < 0
                  ? "text-rose-600 dark:text-rose-400"
                  : "text-gray-900 dark:text-white"
              }`}
            >
              {isLoading ? "..." : formatCurrency(netProfit)}
            </span>
          </div>
        </div>
      </div>

      {/* Chart area */}
      <div className="h-64 mt-2">
        {isLoading ? (
          <div className="h-full flex items-center justify-center bg-gray-50 dark:bg-gray-800/40 rounded-lg">
            <ToothSpinner size={32} />
          </div>
        ) : categories.length > 0 ? (
          <ReactApexChart key={locale} options={chartOptions} series={chartSeries} type="bar" height="100%" />
        ) : (
          <div className="h-full flex items-center justify-center text-xs text-gray-400">
            {t("financial.noIncomeExpenseData", "No income or expense data available for this range.")}
          </div>
        )}
      </div>
    </div>
  );
};
