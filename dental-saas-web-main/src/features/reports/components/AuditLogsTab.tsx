"use client";

import React, { useCallback, useEffect, useState } from "react";
import { DateFilter } from "@/components/common/DateFilter";
import { DataTable, Column } from "@/components/common/DataTable";
import { ErrorState } from "@/components/common/ErrorState";
import Badge from "@/components/ui/badge/Badge";
import { useLocale, useTableFilters } from "@/hooks";
import { ApiError } from "@/lib/api";
import { AuditLog, PaginationMeta } from "@/types";
import { auditLogsApi } from "../api/auditLogsApi";
import { AuditLogDetailModal } from "./AuditLogDetailModal";
import { auditActionFallbackLabel, auditActionTranslationKey } from "../utils/auditActionLabel";
import { EyeIcon } from "@/icons";
import { SelectMenu } from "@/components/form/SelectMenu";

/**
 * Audited record types. The API returns the short name for display and filters on the stored
 * type, which is the model class (no morph map), so the filter sends `App\Models\{type}`.
 */
const AUDIT_RESOURCES = [
  { type: "Patient", key: "patient", fallback: "Patient" },
  { type: "Appointment", key: "appointment", fallback: "Appointment" },
  { type: "Invoice", key: "invoice", fallback: "Invoice" },
  { type: "Payment", key: "payment", fallback: "Payment" },
  { type: "Refund", key: "refund", fallback: "Refund" },
  { type: "Expense", key: "expense", fallback: "Expense" },
  { type: "CashMovement", key: "cashMovement", fallback: "Cash movement" },
  { type: "CashHandover", key: "cashHandover", fallback: "Drawer hand-over" },
  { type: "CashClosing", key: "cashClosing", fallback: "Treasury day closing" },
  { type: "InventoryItem", key: "inventoryItem", fallback: "Inventory Item" },
  { type: "InventoryTransaction", key: "inventoryTransaction", fallback: "Inventory Transaction" },
  { type: "User", key: "user", fallback: "User / Staff" },
] as const;

const resourceFilterValue = (type: string) => `App\\Models\\${type}`;

export const AuditLogsTab: React.FC = () => {
  const { t, formatDateTime } = useLocale();

  const { filters, setFilter } = useTableFilters({
    action: "",
    auditable_type: "",
    from: "",
    to: "",
    page: 1,
    per_page: 15,
  });

  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorState, setErrorState] = useState<{
    message: string;
    statusCode?: number;
  } | null>(null);

  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);

  const fetchLogs = useCallback(async () => {
    setIsLoading(true);
    setErrorState(null);
    try {
      const result = await auditLogsApi.getAuditLogs({
        page: filters.page,
        per_page: filters.per_page,
        action: filters.action || undefined,
        auditable_type: filters.auditable_type || undefined,
        from: filters.from || undefined,
        to: filters.to || undefined,
      });
      setAuditLogs(result.items);
      setMeta(result.meta);
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setErrorState({ message: err.message, statusCode: err.status });
      } else {
        const msg =
          err instanceof Error ? err.message : "Failed to load audit logs";
        setErrorState({ message: msg });
      }
    } finally {
      setIsLoading(false);
    }
  }, [
    filters.page,
    filters.per_page,
    filters.action,
    filters.auditable_type,
    filters.from,
    filters.to,
  ]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const handleOpenDetail = (log: AuditLog) => {
    setSelectedLog(log);
    setIsDetailOpen(true);
  };

  const getActionBadge = (action: string) => {
    switch (action) {
      case "created":
        return <Badge color="success">{t("reports.created", "Created")}</Badge>;
      case "updated":
        return <Badge color="primary">{t("reports.updated", "Updated")}</Badge>;
      case "deleted":
        return <Badge color="error">{t("reports.deleted", "Deleted")}</Badge>;
      case "restored":
        return <Badge color="warning">{t("reports.restored", "Restored")}</Badge>;
      default:
        return (
          <Badge color="light">
            {t(auditActionTranslationKey(action), auditActionFallbackLabel(action))}
          </Badge>
        );
    }
  };

  const getResourceLabel = (type: string) => {
    const resource = AUDIT_RESOURCES.find((item) => item.type === type);
    return resource ? t(`reports.resources.${resource.key}`, resource.fallback) : type;
  };

  const columns: Column<AuditLog>[] = [
    {
      header: t("reports.action", "Action"),
      cell: (log) => getActionBadge(log.action),
    },
    {
      header: t("reports.resource", "Resource"),
      cell: (log) => (
        <div className="flex flex-col">
          <span className="font-semibold text-gray-900 dark:text-white">
            {getResourceLabel(log.auditable_type)}
          </span>
          <span className="text-[11px] font-mono text-gray-400 dark:text-gray-500 truncate max-w-[140px]">
            {log.auditable_id}
          </span>
        </div>
      ),
    },
    {
      header: t("reports.performedBy", "Performed By"),
      cell: (log) => (
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-gray-800 dark:text-gray-200">
            {log.user?.name || t("reports.systemUser", "System")}
          </span>
        </div>
      ),
    },
    {
      header: t("reports.timestamp", "Timestamp"),
      cell: (log) => (
        <span className="text-xs font-mono text-gray-600 dark:text-gray-400">
          {formatDateTime(log.created_at)}
        </span>
      ),
    },
    {
      header: t("reports.changes", "Changes"),
      cell: (log) => {
        const changeCount = Object.keys(log.new_values || {}).length;
        return (
          <span className="text-xs text-gray-500 dark:text-gray-400">
            {changeCount > 0 ? `${changeCount} fields` : "—"}
          </span>
        );
      },
    },
    {
      header: t("common.actions", "Actions"),
      className: "text-start",
      cell: (log) => (
        <button
          onClick={() => handleOpenDetail(log)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-brand-600 dark:text-brand-400 hover:bg-brand-50 dark:hover:bg-brand-950/40 rounded-md transition-colors"
          title={t("reports.viewDetails", "View Details")}
        >
          <EyeIcon className="w-5 h-5 fill-current" />
          <span>{t("reports.viewDetails", "View Details")}</span>
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xs">
        <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
          {/* Action Filter */}
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="audit-action-filter" className="min-w-0 text-xs font-semibold text-gray-500 dark:text-gray-400">
              {t("reports.actionsFilter", "Action")}:
            </label>
            <SelectMenu
              id="audit-action-filter"
              value={filters.action}
              onChange={(next) => setFilter("action", next)}
              className="h-9 w-auto text-xs"
              options={[
                { value: "", label: t("reports.allActions", "All Actions") },
                { value: "created", label: t("reports.created", "Created") },
                { value: "updated", label: t("reports.updated", "Updated") },
                { value: "deleted", label: t("reports.deleted", "Deleted") },
                { value: "restored", label: t("reports.restored", "Restored") },
              ]}
            />
          </div>

          {/* Resource Filter */}
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="audit-resource-filter" className="min-w-0 text-xs font-semibold text-gray-500 dark:text-gray-400">
              {t("reports.resourceFilter", "Resource")}:
            </label>
            <SelectMenu
              id="audit-resource-filter"
              aria-label={t("reports.resourceFilter", "Resource")}
              value={filters.auditable_type}
              onChange={(next) => setFilter("auditable_type", next)}
              className="h-9 w-auto text-xs"
              options={[
                { value: "", label: t("reports.allResources", "All Resources") },
                ...AUDIT_RESOURCES.map((resource) => ({
                  value: resourceFilterValue(resource.type),
                  label: t(`reports.resources.${resource.key}`, resource.fallback),
                })),
              ]}
            />
          </div>

          <DateFilter
            id="report-date-from"
            layout="inline"
            label={t("reports.fromDate", "From")}
            value={String(filters.from || "")}
            onChange={(value) => setFilter("from", value)}
          />

          <DateFilter
            id="report-date-to"
            layout="inline"
            label={t("reports.toDate", "To")}
            value={String(filters.to || "")}
            onChange={(value) => setFilter("to", value)}
          />
        </div>

        {/* Clear Filters */}
        {(filters.action || filters.auditable_type || filters.from || filters.to) && (
          <button
            onClick={() => {
              setFilter("action", "");
              setFilter("auditable_type", "");
              setFilter("from", "");
              setFilter("to", "");
            }}
            className="text-xs text-rose-600 hover:text-rose-700 dark:text-rose-400 font-medium transition-colors"
          >
            {t("common.clear", "Reset Filters")}
          </button>
        )}
      </div>

      {/* Error State */}
      {errorState && (
        <ErrorState
          message={errorState.message}
          statusCode={errorState.statusCode}
          onRetry={fetchLogs}
        />
      )}

      {/* Data Table */}
      {!errorState && (
        <DataTable
          columns={columns}
          data={auditLogs}
          meta={meta}
          isLoading={isLoading}
          onPageChange={(page) => setFilter("page", page)}
          onPerPageChange={(num) => setFilter("per_page", num)}
          emptyTitle={t("reports.emptyTitle", "No audit logs found")}
          emptyDescription={t(
            "reports.emptyDescription",
            "System actions such as creating or editing patients, appointments, and billing will be logged here."
          )}
        />
      )}

      {/* Detail Modal */}
      <AuditLogDetailModal
        isOpen={isDetailOpen}
        onClose={() => setIsDetailOpen(false)}
        auditLog={selectedLog}
      />
    </div>
  );
};
