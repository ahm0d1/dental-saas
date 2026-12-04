"use client";

import React from "react";
import Link from "next/link";
import { useAuth, useLocale } from "@/hooks";
import { Appointment, InvoiceListItem } from "@/types";
import {
  GroupIcon,
  CalenderIcon,
  DollarLineIcon,
  BoxCubeIcon,
  CheckCircleIcon,
  TimeIcon,
} from "@/icons";

interface DashboardMetricsProps {
  totalPatients: number | null;
  todayAppointments: Appointment[];
  invoices: InvoiceListItem[];
  lowStockCount: number;
  lowStockHref?: string;
  /** When false, metric 4 never shows the low-stock tile. */
  enableLowStockMetric?: boolean;
  /** When false, hides revenue/outstanding tiles. */
  showFinancialMetrics?: boolean;
  /** When true, metric 4 may show outstanding balance KPI (requires dashboard:financials). */
  showOutstandingBalanceTile?: boolean;
  totalInvoicedAllTime?: number | null;
  outstandingBalanceAllTime?: number | null;
  isLoading: boolean;
}

const valueClass = "text-xl font-semibold tabular-nums tracking-tight leading-none";

function MetricCard({
  href,
  icon,
  iconWrapClass,
  label,
  value,
  hint,
}: {
  href?: string;
  icon: React.ReactNode;
  iconWrapClass: string;
  label: string;
  value: React.ReactNode;
  hint?: string;
}) {
  const className = [
    "flex h-full min-w-0 items-center gap-3 rounded-md border border-gray-200 bg-surface px-3.5 py-3 shadow-theme-xs dark:border-gray-700 dark:bg-gray-800",
    href
      ? "transition-colors duration-150 hover:border-brand-200 dark:hover:border-brand-800 motion-reduce:transition-none"
      : "",
  ].join(" ");

  const body = (
    <>
      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${iconWrapClass}`}>
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs font-medium text-gray-500 dark:text-gray-400">{label}</span>
        <span className="mt-1 block min-w-0 text-gray-900 dark:text-white">{value}</span>
        {hint ? <span className="sr-only">{hint}</span> : null}
      </span>
    </>
  );

  if (href) {
    return (
      <Link href={href} className={className}>
        {body}
      </Link>
    );
  }

  return <div className={className}>{body}</div>;
}

export const DashboardMetrics: React.FC<DashboardMetricsProps> = ({
  totalPatients,
  todayAppointments,
  lowStockCount,
  lowStockHref = "/inventory?low_stock=true",
  enableLowStockMetric = true,
  showFinancialMetrics = true,
  showOutstandingBalanceTile = false,
  totalInvoicedAllTime = null,
  outstandingBalanceAllTime = null,
  isLoading,
}) => {
  const { user } = useAuth();
  const { t, formatCurrency, formatNumber } = useLocale();
  const isDoctor = user?.role === "doctor";

  const doctorAppointments = isDoctor
    ? todayAppointments.filter((a) => a.doctor_id === user?.id || a.doctor?.id === user?.id)
    : todayAppointments;

  const completedToday = doctorAppointments.filter((a) => a.status === "completed").length;
  const checkedInToday = doctorAppointments.filter((a) => a.status === "checked_in").length;
  const waitingToday = doctorAppointments.filter((a) => a.status === "scheduled").length;

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="flex animate-pulse items-center gap-3 rounded-xl border border-gray-200 bg-surface px-3.5 py-3 dark:border-gray-700 dark:bg-gray-800"
          >
            <div className="h-8 w-8 shrink-0 rounded-lg bg-gray-200 dark:bg-gray-700" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="h-3 w-20 rounded bg-gray-200 dark:bg-gray-700" />
              <div className="h-5 w-14 rounded bg-gray-200 dark:bg-gray-700" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (isDoctor) {
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          href="/calendar"
          icon={<CalenderIcon className="h-6 w-6 fill-current" />}
          iconWrapClass="bg-brand-50 text-brand-600 dark:bg-brand-950/50 dark:text-brand-400"
          label={t("dashboard.myPatientsToday", "My Patients Today")}
          value={<span className={valueClass}>{formatNumber(doctorAppointments.length)}</span>}
        />
        <MetricCard
          icon={<CheckCircleIcon className="h-6 w-6 fill-current" />}
          iconWrapClass="bg-success-50 text-success-600 dark:bg-success-950/40 dark:text-success-400"
          label={t("dashboard.completedToday", "Completed Today")}
          value={<span className={valueClass}>{formatNumber(completedToday)}</span>}
        />
        <MetricCard
          icon={<GroupIcon className="h-6 w-6 fill-current" />}
          iconWrapClass="bg-blue-light-50 text-blue-light-700 dark:bg-blue-light-950/40 dark:text-blue-light-300"
          label={t("dashboard.checkedInToday", "Checked In")}
          value={<span className={valueClass}>{formatNumber(checkedInToday)}</span>}
        />
        <MetricCard
          href="/calendar"
          icon={<TimeIcon className="h-5 w-5 fill-current" />}
          iconWrapClass="bg-warning-50 text-warning-700 dark:bg-warning-950/40 dark:text-warning-300"
          label={t("dashboard.waitingToday", "Still Scheduled")}
          value={<span className={valueClass}>{formatNumber(waitingToday)}</span>}
        />
      </div>
    );
  }

  if (!showFinancialMetrics) {
    return null;
  }

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <MetricCard
        href="/patients"
        icon={<GroupIcon className="h-6 w-6 fill-current" />}
        iconWrapClass="bg-brand-50 text-brand-600 dark:bg-brand-950/50 dark:text-brand-400"
        label={t("dashboard.totalPatients", "Total Patients")}
          value={
            <span className={valueClass}>
              {totalPatients !== null ? formatNumber(totalPatients) : "—"}
            </span>
          }
        />
      <MetricCard
        href="/calendar"
        icon={<CalenderIcon className="h-6 w-6 fill-current" />}
        iconWrapClass="bg-blue-light-50 text-blue-light-700 dark:bg-blue-light-950/40 dark:text-blue-light-300"
        label={t("dashboard.todayAppointments", "Today's Appointments")}
        value={
          <span className="flex items-baseline gap-1.5">
            <span className={valueClass}>{formatNumber(todayAppointments.length)}</span>
            {completedToday > 0 && (
              <span className="text-[11px] font-medium text-success-600 dark:text-success-400">
                {formatNumber(completedToday)} {t("enums.appointmentStatus.completed", "completed")}
              </span>
            )}
          </span>
        }
      />
      <MetricCard
        href="/invoices"
        icon={<DollarLineIcon className="h-6 w-6 fill-current" />}
        iconWrapClass="bg-success-50 text-success-600 dark:bg-success-950/40 dark:text-success-400"
        label={t("dashboard.totalRevenue", "Total Invoiced")}
          value={
            <span className={`${valueClass} block font-mono`}>
              {formatCurrency(Number(totalInvoicedAllTime) || 0)}
            </span>
          }
        hint={t(
          "dashboard.totalInvoicedHint",
          "All active invoices (excludes cancelled and refunded). Refunds do not change invoice totals."
        )}
      />
      {showOutstandingBalanceTile ? (
        <MetricCard
          href="/invoices?status=unpaid"
          icon={<DollarLineIcon className="h-6 w-6 fill-current" />}
          iconWrapClass="bg-warning-50 text-warning-700 dark:bg-warning-950/40 dark:text-warning-300"
          label={t("dashboard.outstandingBalance", "Outstanding")}
          value={
            <span className={`${valueClass} block font-mono`}>
              {formatCurrency(Number(outstandingBalanceAllTime) || 0)}
            </span>
          }
          hint={t(
            "dashboard.outstandingBalanceHint",
            "Remaining balance on open invoices after payments, deductions, and refunds."
          )}
        />
      ) : enableLowStockMetric && lowStockCount > 0 ? (
        <MetricCard
          href={lowStockHref}
          icon={<BoxCubeIcon className="h-6 w-6 fill-current" />}
          iconWrapClass="bg-accent-50 text-accent-700 dark:bg-accent-900/30 dark:text-accent-400"
          label={t("dashboard.lowStockItems", "Low Stock Supplies")}
          value={
            <span className={`${valueClass} text-accent-700 dark:text-accent-400`}>
              {formatNumber(lowStockCount)} {t("inventory.items", "items")}
            </span>
          }
        />
      ) : null}
    </div>
  );
};
