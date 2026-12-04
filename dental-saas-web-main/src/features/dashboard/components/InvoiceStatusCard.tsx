"use client";

import React, { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { DateRange, InvoiceStatusAnalyticsData } from "@/types";
import { dashboardApi } from "../api/dashboardApi";
import { DateRangeDropdown } from "./DateRangeDropdown";
import { useLocale } from "@/hooks";
import ToothSpinner from "@/components/common/ToothSpinner";

const ReactApexChart = dynamic(() => import("react-apexcharts"), {
  ssr: false,
  loading: () => (
    <div className="h-72 flex items-center justify-center bg-gray-50 dark:bg-gray-800/40 rounded-lg">
      <ToothSpinner size={32} />
    </div>
  ),
});

export const InvoiceStatusCard: React.FC = () => {
  const { t, locale, formatCurrency } = useLocale();
  const [range, setRange] = useState<DateRange>("this_month");
  const [data, setData] = useState<InvoiceStatusAnalyticsData | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchData = useCallback(async (selectedRange: DateRange) => {
    setIsLoading(true);
    try {
      const res = await dashboardApi.getInvoiceStatus(selectedRange);
      setData(res);
    } catch (err) {
      console.error("Failed to fetch invoice status distribution:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData(range);
  }, [range, fetchData]);

  const series = [
    data?.paid || 0,
    data?.partial || 0,
    data?.unpaid || 0,
    data?.refunded || 0,
  ];

  const labels = [
    t("enums.invoiceStatus.paid", "Paid"),
    t("enums.invoiceStatus.partial", "Partially Paid"),
    t("enums.invoiceStatus.unpaid", "Unpaid"),
    t("enums.invoiceStatus.refunded", "Refunded"),
  ];

  const total = data?.total || 0;

  const chartOptions: ApexCharts.ApexOptions = {
    chart: {
      type: "donut",
      fontFamily: "inherit",
      background: "transparent",
    },
    labels,
    colors: ["#10b981", "#f59e0b", "#ef4444", "#8b5cf6"],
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
              label: t("financial.totalInvoicedLabel", "Total Invoiced"),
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
            {t("financial.chartStatusTitle", "Invoice Status Distribution")}
          </h3>
          <DateRangeDropdown value={range} onChange={setRange} disabled={isLoading} />
        </div>
        <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
          {t("financial.chartStatusSubtitle", "Financial distribution by invoice status amount")}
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
              {t("financial.noInvoicesRecorded", "No invoices recorded for this range.")}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
