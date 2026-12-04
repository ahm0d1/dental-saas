"use client";

import React, { useEffect, useState, useCallback } from "react";
import dynamic from "next/dynamic";
import { CashflowData, DateRange } from "@/types";
import { dashboardApi } from "../api/dashboardApi";
import { DateRangeDropdown } from "./DateRangeDropdown";
import { useLocale } from "@/hooks";
import ToothSpinner from "@/components/common/ToothSpinner";
import { useClinicChartColors } from "@/features/clinic/theme/useClinicChartColors";

const ReactApexChart = dynamic(() => import("react-apexcharts"), {
  ssr: false,
  loading: () => (
    <div className="h-64 flex items-center justify-center bg-gray-50 dark:bg-gray-800/40 rounded-lg">
      <ToothSpinner size={32} />
    </div>
  ),
});

export const CashflowCard: React.FC = () => {
  const { t, locale, formatCurrency } = useLocale();
  const { themeId, colors: themeColors } = useClinicChartColors();
  const [range, setRange] = useState<DateRange>("this_month");
  const [data, setData] = useState<CashflowData | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchData = useCallback(async (selectedRange: DateRange) => {
    setIsLoading(true);
    try {
      const res = await dashboardApi.getCashflow(selectedRange);
      setData(res);
    } catch (err) {
      console.error("Failed to fetch cashflow data:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData(range);
  }, [range, fetchData]);

  const categories = data?.points?.map((p) => p.date) || [];
  const amounts = data?.points?.map((p) => p.amount) || [];
  const firstDate = categories.length > 0 ? categories[0] : "";
  const lastDate = categories.length > 0 ? categories[categories.length - 1] : "";
  const dateSpanText = firstDate && lastDate ? `${firstDate} - ${lastDate}` : "";

  const chartOptions: ApexCharts.ApexOptions = {
    chart: {
      type: "area",
      toolbar: { show: false },
      fontFamily: "inherit",
      background: "transparent",
      sparkline: { enabled: false },
    },
    colors: [themeColors?.[0] ?? "#425b9a"],
    stroke: {
      curve: "smooth",
      width: 2.5,
    },
    fill: {
      type: "gradient",
      gradient: {
        shade: "light",
        type: "vertical",
        shadeIntensity: 0.4,
        gradientToColors: [themeColors?.[2] ?? "#76c0ec"],
        inverseColors: false,
        opacityFrom: 0.45,
        opacityTo: 0.05,
        stops: [0, 90, 100],
      },
    },
    dataLabels: { enabled: false },
    markers: {
      size: 0,
      hover: {
        size: 5,
        sizeOffset: 2,
      },
    },
    xaxis: {
      categories,
      labels: {
        style: { colors: "#9CA3AF", fontSize: "11px" },
      },
      axisBorder: { show: false },
      axisTicks: { show: false },
      crosshairs: {
        show: true,
        width: 1,
        stroke: {
          color: "#6366F1",
          dashArray: 3,
        },
      },
    },
    yaxis: {
      opposite: locale === "ar",
      labels: {
        style: { colors: "#9CA3AF", fontSize: "11px" },
        formatter: (val: number) => {
          if (val >= 1000000) return `${(val / 1000000).toFixed(1)}M`;
          if (val >= 1000) return `${(val / 1000).toFixed(val % 1000 === 0 ? 0 : 1)}K`;
          return `${val}`;
        },
      },
    },
    legend: { show: false, horizontalAlign: locale === "ar" ? "right" : "left" },
    tooltip: {
      theme: "light",
      y: {
        formatter: (val: number) => `${t("financial.cashCollected", "Cash Collected")}: ${formatCurrency(val)}`,
      },
    },
    grid: {
      borderColor: "#E5E7EB20",
      strokeDashArray: 4,
      yaxis: { lines: { show: true } },
      xaxis: { lines: { show: false } },
    },
  };

  const chartSeries = [{ name: t("financial.cashCollected", "Cash Collected"), data: amounts }];

  return (
    <div className="p-5 bg-white border border-gray-100 rounded-xl shadow-xs dark:border-gray-800 dark:bg-gray-800/40">
      {/* Top Header */}
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-base font-bold text-gray-900 dark:text-white">
          {t("financial.cashflowTitle", "Cashflow")}
        </h3>
        <DateRangeDropdown value={range} onChange={setRange} disabled={isLoading} />
      </div>

      {/* Stats Subheader Row */}
      <div className="flex flex-wrap items-end justify-between gap-4 mb-4">
        <div>
          <span className="text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider block mb-1">
            {t("financial.totalCashLabel", "TOTAL CASH")}
          </span>
          <div className="flex items-center gap-3">
            <h2 className="text-3xl font-extrabold font-mono text-gray-900 dark:text-white">
              {isLoading ? "..." : formatCurrency(data?.total || 0)}
            </h2>

            {data !== null && (
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                  data.change_pct >= 0
                    ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400"
                    : "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400"
                }`}
              >
                {data.change_pct >= 0 ? "▲" : "▼"} {Math.abs(data.change_pct)}%
              </span>
            )}
          </div>
        </div>

        {dateSpanText && (
          <span className="text-xs font-medium text-gray-400 dark:text-gray-500">
            {dateSpanText}
          </span>
        )}
      </div>

      {/* Chart */}
      <div className="h-64 mt-2">
        {isLoading ? (
          <div className="h-full flex items-center justify-center bg-gray-50 dark:bg-gray-800/40 rounded-lg">
            <ToothSpinner size={32} />
          </div>
        ) : categories.length > 0 ? (
          <ReactApexChart key={`${themeId}-${locale}`} options={chartOptions} series={chartSeries} type="area" height="100%" />
        ) : (
          <div className="h-full flex items-center justify-center text-xs text-gray-400">
            {t("financial.noCashflowData", "No cashflow data available for this date range.")}
          </div>
        )}
      </div>
    </div>
  );
};
