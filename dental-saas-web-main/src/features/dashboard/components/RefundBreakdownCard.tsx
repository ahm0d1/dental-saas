"use client";

import React, { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { DateRange, RefundBreakdownData } from "@/types";
import { dashboardApi } from "../api/dashboardApi";
import { DateRangeDropdown } from "./DateRangeDropdown";
import { useEnumLabels, useLocale } from "@/hooks";
import ToothSpinner from "@/components/common/ToothSpinner";
import { REFUND_REASON_CODES } from "@/features/refunds/constants/refundReasons";

const ReactApexChart = dynamic(() => import("react-apexcharts"), {
  ssr: false,
  loading: () => (
    <div className="h-72 flex items-center justify-center bg-gray-50 dark:bg-gray-800/40 rounded-lg">
      <ToothSpinner size={32} />
    </div>
  ),
});

export const RefundBreakdownCard: React.FC = () => {
  const { t, locale, formatCurrency } = useLocale();
  const { getLabel } = useEnumLabels();
  const [range, setRange] = useState<DateRange>("this_month");
  const [data, setData] = useState<RefundBreakdownData | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchData = useCallback(async (selectedRange: DateRange) => {
    setIsLoading(true);
    try {
      const res = await dashboardApi.getRefundBreakdown(selectedRange);
      setData(res);
    } catch (err) {
      console.error("Failed to fetch refund breakdown:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData(range);
  }, [range, fetchData]);

  const series = REFUND_REASON_CODES.map((code) => data?.by_reason?.[code] || 0);
  const labels = REFUND_REASON_CODES.map((code) => getLabel("refundReason", code) || code);
  const total = data?.total_amount || 0;

  const chartOptions: ApexCharts.ApexOptions = {
    chart: {
      type: "donut",
      fontFamily: "inherit",
      background: "transparent",
    },
    labels,
    colors: ["#8b5cf6", "#6366f1", "#ec4899", "#f59e0b", "#06b6d4", "#6b7280"],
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
              label: t("financial.refundedMtd", "Refunded"),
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
            {t("financial.refundsByReasonTitle", "Refunds by reason")}
          </h3>
          <DateRangeDropdown value={range} onChange={setRange} disabled={isLoading} />
        </div>
        <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">
          {t("financial.refundsByReasonSubtitle", "Refunded amounts grouped by reason for the selected period")}
        </p>
        <p className="text-xs text-gray-400 mb-4">
          {t("financial.refundsCount", "Refund operations")}: {data?.total_count ?? 0}
        </p>

        <div className="h-72 flex items-center justify-center">
          {isLoading ? (
            <div className="w-full h-full flex items-center justify-center bg-gray-50 dark:bg-gray-800/40 rounded-lg">
              <ToothSpinner size={32} />
            </div>
          ) : total > 0 ? (
            <ReactApexChart key={locale} options={chartOptions} series={series} type="donut" height="100%" width="100%" />
          ) : (
            <div className="text-xs text-gray-400 text-center py-10">
              {t("financial.noRefundsRecorded", "No refunds recorded for this range.")}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
