"use client";

import React from "react";
import { Modal } from "@/components/ui/modal";
import Badge from "@/components/ui/badge/Badge";
import { useLocale } from "@/hooks";
import { AuditLog } from "@/types";
import { auditActionFallbackLabel, auditActionTranslationKey } from "../utils/auditActionLabel";

interface AuditLogDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  auditLog: AuditLog | null;
}

export const AuditLogDetailModal: React.FC<AuditLogDetailModalProps> = ({
  isOpen,
  onClose,
  auditLog,
}) => {
  const { t, formatDateTime } = useLocale();

  if (!auditLog) return null;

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
    switch (type) {
      case "Patient":
        return t("reports.resources.patient", "Patient");
      case "Appointment":
        return t("reports.resources.appointment", "Appointment");
      case "Invoice":
        return t("reports.resources.invoice", "Invoice");
      case "Payment":
        return t("reports.resources.payment", "Payment");
      case "InventoryItem":
        return t("reports.resources.inventoryItem", "Inventory Item");
      case "InventoryTransaction":
        return t("reports.resources.inventoryTransaction", "Inventory Transaction");
      case "User":
        return t("reports.resources.user", "User / Staff");
      default:
        return type;
    }
  };

  const formatValue = (val: unknown): string => {
    if (val === null || val === undefined) return "—";
    if (typeof val === "boolean") return val ? "true" : "false";
    if (typeof val === "object") return JSON.stringify(val);
    return String(val);
  };

  const oldValues = auditLog.old_values || {};
  const newValues = auditLog.new_values || {};
  const allKeys = Array.from(
    new Set([...Object.keys(oldValues), ...Object.keys(newValues)])
  ).filter((k) => k !== "updated_at");

  return (
    <Modal isOpen={isOpen} onClose={onClose} className="max-w-2xl p-6">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-800 pb-4 mb-4">
        <div>
          <h3 className="text-lg font-semibold text-gray-800 dark:text-white">
            {t("reports.detailsTitle", "Audit Record Details")}
          </h3>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
            {t(
              "reports.detailsSubtitle",
              "Inspect recorded before and after data for this operational change."
            )}
          </p>
        </div>
      </div>

      {/* Meta Info Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 mb-5 rounded-lg bg-gray-50 dark:bg-gray-800/60 border border-gray-100 dark:border-gray-800 text-xs">
        <div>
          <span className="text-gray-500 dark:text-gray-400 block mb-1">
            {t("reports.action", "Action")}
          </span>
          <div>{getActionBadge(auditLog.action)}</div>
        </div>

        <div>
          <span className="text-gray-500 dark:text-gray-400 block mb-1">
            {t("reports.resource", "Resource")}
          </span>
          <span className="font-semibold text-gray-800 dark:text-white">
            {getResourceLabel(auditLog.auditable_type)}
          </span>
        </div>

        <div>
          <span className="text-gray-500 dark:text-gray-400 block mb-1">
            {t("reports.performedBy", "Performed By")}
          </span>
          <span className="font-medium text-gray-800 dark:text-white">
            {auditLog.user?.name || t("reports.systemUser", "System")}
          </span>
        </div>

        <div>
          <span className="text-gray-500 dark:text-gray-400 block mb-1">
            {t("reports.timestamp", "Timestamp")}
          </span>
          <span className="font-mono text-gray-700 dark:text-gray-300">
            {formatDateTime(auditLog.created_at)}
          </span>
        </div>
      </div>

      {/* Resource ID row */}
      <div className="flex items-center gap-2 mb-4 text-xs font-mono text-gray-500 dark:text-gray-400 px-1">
        <span className="font-sans font-semibold text-gray-600 dark:text-gray-300">
          {t("reports.resourceId", "Resource ID")}:
        </span>
        <span className="px-2 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300">
          {auditLog.auditable_id}
        </span>
      </div>

      {/* Field Changes Table */}
      <div className="dental-table-shell">
        <div className="max-h-[320px] overflow-y-auto custom-scrollbar">
          {allKeys.length === 0 ? (
            <div className="p-6 text-center text-sm text-gray-500 dark:text-gray-400">
              {t(
                "reports.noChangesRecorded",
                "No field changes were recorded in this action payload."
              )}
            </div>
          ) : (
            <table className="dental-table text-xs">
              <thead className="dental-table-head sticky top-0 z-10">
                <tr>
                  <th className="dental-table-th">{t("reports.field", "Field")}</th>
                  <th className="dental-table-th">{t("reports.before", "Previous Value")}</th>
                  <th className="dental-table-th">{t("reports.after", "New Value")}</th>
                </tr>
              </thead>
              <tbody>
                {allKeys.map((key, rowIdx) => {
                  const oldVal = oldValues[key];
                  const newVal = newValues[key];
                  return (
                    <tr
                      key={key}
                      className={`dental-table-row ${rowIdx % 2 === 1 ? "dental-table-row-alt" : ""}`}
                    >
                      <td className="dental-table-td font-medium capitalize whitespace-nowrap">
                        {key.replace(/_/g, " ")}
                      </td>
                      <td className="dental-table-td dental-table-td-muted font-mono break-all max-w-[200px]">
                        {formatValue(oldVal)}
                      </td>
                      <td className="dental-table-td font-mono font-medium break-all max-w-[200px]">
                        {formatValue(newVal)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Footer Close */}
      <div className="flex items-center justify-end pt-4 mt-4 border-t border-gray-100 dark:border-gray-800">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700 transition-colors"
        >
          {t("common.close", "Close")}
        </button>
      </div>
    </Modal>
  );
};
