"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useCan, useLocale } from "@/hooks";
import { queryKeys } from "@/lib/query/queryKeys";
import { labWorksApi } from "../api/labWorksApi";

export const LabWorksCounters: React.FC = () => {
  const canView = useCan("labWork:view");
  const { t, formatNumber } = useLocale();

  const { data: counts } = useQuery({
    queryKey: queryKeys.labWorks.summary(),
    queryFn: () => labWorksApi.getSummary(),
    enabled: canView,
    staleTime: 15_000,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
  });

  if (!canView || !counts) return null;

  const items = [
    {
      href: "/lab-works",
      label: t("labWorks.counters.atLab", "At the lab"),
      value: counts.at_lab,
      dot: "bg-brand-500",
      valueClass: "text-gray-900 dark:text-white",
    },
    {
      href: "/lab-works?timing=overdue",
      label: t("labWorks.counters.overdue", "Overdue"),
      value: counts.overdue,
      dot: counts.overdue > 0 ? "bg-rose-500" : "bg-gray-300 dark:bg-gray-600",
      valueClass: counts.overdue > 0 ? "text-rose-600 dark:text-rose-400" : "text-gray-900 dark:text-white",
    },
    {
      href: "/lab-works?timing=due_this_week",
      label: t("labWorks.counters.dueThisWeek", "Due this week"),
      value: counts.due_this_week,
      dot: counts.due_this_week > 0 ? "bg-warning-500" : "bg-gray-300 dark:bg-gray-600",
      valueClass: "text-gray-900 dark:text-white",
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className="flex min-w-0 items-center gap-3 rounded-md border border-gray-200 bg-surface px-3.5 py-2.5 shadow-theme-xs transition-colors duration-150 hover:border-brand-200 motion-reduce:transition-none dark:border-gray-700 dark:bg-gray-800 dark:hover:border-brand-800"
        >
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${item.dot}`} aria-hidden />
          <span className="min-w-0 flex-1 truncate text-xs font-medium text-gray-500 dark:text-gray-400">
            {item.label}
          </span>
          <span className={`text-lg font-semibold tabular-nums leading-none ${item.valueClass}`}>
            {formatNumber(item.value)}
          </span>
        </Link>
      ))}
    </div>
  );
};
