"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ErrorState } from "@/components/common/ErrorState";
import { TableSkeleton } from "@/components/common/LoadingSkeleton";
import { useLocale } from "@/hooks";
import { useAuth } from "@/context/AuthContext";
import { hasPermission } from "@/lib/permissions";
import { AuditLogsTab } from "@/features/reports/components/AuditLogsTab";
import { RefundsList } from "@/features/refunds/components/RefundsList";
import { NavTabs } from "@/components/common/NavTabs";
import { DocsIcon, DollarLineIcon } from "@/icons";

type ReportTab = "auditLog" | "refunds";

function ReportsPageContent() {
  const { t } = useLocale();
  const { user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const canViewAudit = hasPermission(user?.role, "auditLog:view", user?.permissions);
  const canViewRefunds = hasPermission(user?.role, "invoice:refund", user?.permissions);
  const canOpen =
    canViewAudit || canViewRefunds || hasPermission(user?.role, "reports:view", user?.permissions);

  const requestedTab = searchParams.get("tab");
  const defaultTab: ReportTab = canViewAudit ? "auditLog" : "refunds";
  const [activeTab, setActiveTab] = useState<ReportTab>(() =>
    requestedTab === "refunds" && canViewRefunds
      ? "refunds"
      : requestedTab === "auditLog" && canViewAudit
        ? "auditLog"
        : defaultTab
  );

  useEffect(() => {
    if (requestedTab === "refunds" && canViewRefunds) {
      setActiveTab("refunds");
      return;
    }
    if (requestedTab === "auditLog" && canViewAudit) {
      setActiveTab("auditLog");
      return;
    }
    if (canViewAudit) setActiveTab("auditLog");
    else if (canViewRefunds) setActiveTab("refunds");
  }, [requestedTab, canViewAudit, canViewRefunds]);

  const selectTab = (id: ReportTab) => {
    setActiveTab(id);
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", id);
    router.replace(`/reports?${params.toString()}`, { scroll: false });
  };

  if (!canOpen) {
    return (
      <ErrorState
        statusCode={403}
        title={t("reports.restrictedTitle", "Reports Access Restricted")}
        message={t(
          "reports.restrictedDescription",
          "Only clinic owners have permission to view practice reports and system audit logs."
        )}
      />
    );
  }

  const tabs = [
    ...(canViewAudit
      ? [
          {
            id: "auditLog",
            label: t("reports.auditLogsTab", "Audit Log"),
            icon: <DocsIcon className="w-6 h-6 fill-current" />,
          },
        ]
      : []),
    ...(canViewRefunds
      ? [
          {
            id: "refunds",
            label: t("reports.refundsTab", "Refunds"),
            icon: <DollarLineIcon className="w-6 h-6 fill-current" />,
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
          {t("reports.title", "Reports & Activity Logs")}
        </h1>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {t(
            "reports.subtitle",
            "Review clinic activity history, system audit logs, and clinical record changes."
          )}
        </p>
      </div>

      <NavTabs
        activeId={activeTab}
        onChange={(id) => selectTab(id as ReportTab)}
        ariaLabel={t("reports.tabs", "Reports sections")}
        tabs={tabs}
      />

      {activeTab === "auditLog" && canViewAudit && <AuditLogsTab />}
      {activeTab === "auditLog" && !canViewAudit && (
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {t("rolePermissions.reportsOnly", "Practice totals stay on the dashboard. Audit logs are turned off for your role.")}
        </p>
      )}
      {activeTab === "refunds" && canViewRefunds && <RefundsList />}
    </div>
  );
}

export default function ReportsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6">
          <TableSkeleton rows={8} columns={6} />
        </div>
      }
    >
      <ReportsPageContent />
    </Suspense>
  );
}
