"use client";

import React, { useEffect, useState, useCallback } from "react";
import { DateRange, PatientsAnalyticsData } from "@/types";
import { dashboardApi } from "../api/dashboardApi";
import { DateRangeDropdown } from "./DateRangeDropdown";
import { useLocale } from "@/hooks";

export const PatientsCard: React.FC = () => {
  const { t, formatNumber } = useLocale();
  const [range, setRange] = useState<DateRange>("this_month");
  const [data, setData] = useState<PatientsAnalyticsData | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchData = useCallback(async (selectedRange: DateRange) => {
    setIsLoading(true);
    try {
      const res = await dashboardApi.getPatients(selectedRange);
      setData(res);
    } catch (err) {
      console.error("Failed to fetch patient analytics data:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData(range);
  }, [range, fetchData]);

  const total = data
    ? data.scheduled + data.completed + data.no_show + data.cancelled
    : 0;

  const items = [
    {
      label: t("financial.scheduled", "Scheduled"),
      key: "scheduled",
      count: data?.scheduled || 0,
      color: "bg-blue-500",
      textColor: "text-blue-600 dark:text-blue-400",
    },
    {
      label: t("financial.completed", "Shown"),
      key: "completed",
      count: data?.completed || 0,
      color: "bg-emerald-500",
      textColor: "text-emerald-600 dark:text-emerald-400",
    },
    {
      label: t("financial.noShow", "No-Show"),
      key: "no_show",
      count: data?.no_show || 0,
      color: "bg-rose-500",
      textColor: "text-rose-600 dark:text-rose-400",
    },
    {
      label: t("financial.cancelled", "Cancelled"),
      key: "cancelled",
      count: data?.cancelled || 0,
      color: "bg-gray-400 dark:bg-gray-500",
      textColor: "text-gray-600 dark:text-gray-400",
    },
  ];

  return (
    <div className="p-5 bg-white border border-gray-100 rounded-xl shadow-xs dark:border-gray-800 dark:bg-gray-800/40 flex flex-col justify-between">
      {/* Header */}
      <div>
        <div className="flex items-center justify-between mb-1">
          <h3 className="text-base font-bold text-gray-900 dark:text-white">
            {t("financial.patientsTitle", "Patients")}
          </h3>
          <DateRangeDropdown value={range} onChange={setRange} disabled={isLoading} />
        </div>
        <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
          {t("financial.patientsSubtitle", "Appointment status breakdown ({total} total)").replace("{total}", formatNumber(total))}
        </p>

        {/* Content */}
        {isLoading ? (
          <div className="space-y-4 py-4 animate-pulse">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-12 bg-gray-100 dark:bg-gray-800 rounded-lg" />
            ))}
          </div>
        ) : (
          <div className="space-y-4 py-2">
            {items.map((item) => {
              const pct = total > 0 ? Math.round((item.count / total) * 100) : 0;

              return (
                <div key={item.key} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2">
                      <span className={`text-xl font-bold font-mono ${item.textColor}`}>
                        {formatNumber(item.count)}
                      </span>
                      <span className="font-semibold text-gray-700 dark:text-gray-300">
                        {item.label}
                      </span>
                    </div>
                    <span className="text-xs font-mono font-medium text-gray-500 dark:text-gray-400">
                      {pct}%
                    </span>
                  </div>

                  {/* Horizontal Bar */}
                  <div className="w-full h-2.5 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full ${item.color} transition-all duration-500 rounded-full`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
