"use client";

import React, { useCallback, useEffect, useState } from "react";
import { DataTable, Column } from "@/components/common/DataTable";
import { ErrorState } from "@/components/common/ErrorState";
import Badge from "@/components/ui/badge/Badge";
import { Modal } from "@/components/ui/modal";
import { useCan, useLocale, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import { Lab, PaginationMeta } from "@/types";
import { labsApi } from "../api/labsApi";
import { LabFormModal } from "./LabFormModal";
import { SelectMenu } from "@/components/form/SelectMenu";

interface LabsTabProps {
  refreshKey: number;
  onChanged: () => void;
}

function dash(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  return String(value);
}

export const LabsTab: React.FC<LabsTabProps> = ({ refreshKey, onChanged }) => {
  const { t } = useLocale();
  const { toast } = useToast();
  const canEdit = useCan("lab:edit");
  const canDelete = useCan("lab:delete");
  const [status, setStatus] = useState<"active" | "inactive" | "all">("active");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<Lab[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorState, setErrorState] = useState<{ message: string; statusCode?: number } | null>(null);
  const [viewLab, setViewLab] = useState<Lab | null>(null);
  const [editLab, setEditLab] = useState<Lab | null>(null);
  const [deleteLab, setDeleteLab] = useState<Lab | null>(null);
  const [deactivateLab, setDeactivateLab] = useState<Lab | null>(null);
  const [isWorking, setIsWorking] = useState(false);

  const fetchLabs = useCallback(async () => {
    setIsLoading(true);
    setErrorState(null);
    try {
      const result = await labsApi.getLabs({ status, page, per_page: 15 });
      setItems(result.items);
      setMeta(result.meta);
    } catch (err) {
      if (err instanceof ApiError) setErrorState({ message: err.message, statusCode: err.status });
      else setErrorState({ message: t("labs.loadError", "Could not load labs.") });
    } finally {
      setIsLoading(false);
    }
  }, [page, status, t]);

  useEffect(() => {
    fetchLabs();
  }, [fetchLabs, refreshKey]);

  const runDeactivate = async (lab: Lab, active: boolean) => {
    setIsWorking(true);
    try {
      if (active) await labsApi.reactivateLab(lab.id);
      else await labsApi.deactivateLab(lab.id);
      toast.success(active ? t("labs.reactivateSuccess", "Lab reactivated.") : t("labs.deactivateSuccess", "Lab deactivated."));
      setDeactivateLab(null);
      onChanged();
      fetchLabs();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("labs.saveError", "Could not save the lab."));
    } finally {
      setIsWorking(false);
    }
  };

  const runDelete = async (lab: Lab) => {
    setIsWorking(true);
    try {
      await labsApi.deleteLab(lab.id);
      toast.success(t("labs.deleteSuccess", "Lab deleted."));
      setDeleteLab(null);
      onChanged();
      fetchLabs();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("labs.deleteError", "Could not delete the lab."));
    } finally {
      setIsWorking(false);
    }
  };

  const columns: Column<Lab>[] = [
    {
      header: t("labs.name", "Lab name"),
      cell: (lab) => <span className="font-semibold text-gray-900 dark:text-white">{lab.name}</span>,
    },
    {
      header: t("labs.phone", "Phone"),
      cell: (lab) => lab.phone,
    },
    {
      header: t("labs.contactPerson", "Contact person"),
      cell: (lab) => dash(lab.contact_person),
    },
    {
      header: t("labs.address", "Address"),
      cell: (lab) => <span className="line-clamp-2">{dash(lab.address)}</span>,
    },
    {
      header: t("labs.turnaround", "Default turnaround (days)"),
      cell: (lab) => dash(lab.default_turnaround_days),
    },
    {
      header: t("labs.active", "Active"),
      cell: (lab) => (
        <Badge color={lab.is_active ? "success" : "light"} size="sm">
          {lab.is_active ? t("labs.active", "Active") : t("labs.inactive", "Inactive")}
        </Badge>
      ),
    },
    {
      header: t("common.actions", "Actions"),
      className: "text-end",
      cell: (lab) => (
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          <button type="button" onClick={() => setViewLab(lab)} className="px-2.5 py-1.5 text-xs font-semibold text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-200">
            {t("common.view", "View")}
          </button>
          {canEdit && (
            <button type="button" onClick={() => setEditLab(lab)} className="px-2.5 py-1.5 text-xs font-semibold text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-200">
              {t("common.edit", "Edit")}
            </button>
          )}
          {canEdit && lab.is_active && (
            <button type="button" onClick={() => setDeactivateLab(lab)} className="px-2.5 py-1.5 text-xs font-semibold text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-200">
              {t("labs.deactivate", "Deactivate")}
            </button>
          )}
          {canEdit && !lab.is_active && (
            <button type="button" onClick={() => void runDeactivate(lab, true)} className="px-2.5 py-1.5 text-xs font-semibold text-brand-700 bg-brand-50 rounded-lg hover:bg-brand-100 dark:bg-brand-950/40 dark:text-brand-300">
              {t("labs.reactivate", "Reactivate")}
            </button>
          )}
          {canDelete && (
            <button type="button" onClick={() => setDeleteLab(lab)} className="px-2.5 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 rounded-lg hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-300">
              {t("common.delete", "Delete")}
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <SelectMenu
        aria-label={t("labs.active", "Active")}
        value={status}
        onChange={(next) => {
          setStatus(next as "active" | "inactive" | "all");
          setPage(1);
        }}
        className="h-9 max-w-xs text-xs"
        options={[
          { value: "active", label: t("labs.active", "Active") },
          ...(canEdit
            ? [
                { value: "inactive", label: t("labs.inactive", "Inactive") },
                { value: "all", label: t("labs.all", "All") },
              ]
            : []),
        ]}
      />

      {errorState ? (
        <ErrorState message={errorState.message} statusCode={errorState.statusCode} onRetry={fetchLabs} />
      ) : (
        <DataTable
          columns={columns}
          data={items}
          meta={meta}
          isLoading={isLoading}
          onPageChange={setPage}
          emptyTitle={status === "inactive" ? t("labs.emptyInactive", "No inactive labs.") : t("labs.empty", "No labs yet.")}
          emptyDescription={t(
            "labs.emptyDescription",
            "There are no items to display at this time."
          )}
          keyExtractor={(lab) => lab.id}
        />
      )}

      <Modal isOpen={!!viewLab} onClose={() => setViewLab(null)} className="max-w-lg p-6">
        {viewLab && (
          <div className="space-y-3">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white">{t("labs.details", "Lab details")}</h3>
            <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-gray-500 dark:text-gray-400">{t("labs.name", "Lab name")}</dt>
                <dd className="font-medium text-gray-900 dark:text-white">{viewLab.name}</dd>
              </div>
              <div>
                <dt className="text-gray-500 dark:text-gray-400">{t("labs.phone", "Phone")}</dt>
                <dd className="font-medium text-gray-900 dark:text-white">{viewLab.phone}</dd>
              </div>
              <div>
                <dt className="text-gray-500 dark:text-gray-400">{t("labs.contactPerson", "Contact person")}</dt>
                <dd className="font-medium text-gray-900 dark:text-white">{dash(viewLab.contact_person)}</dd>
              </div>
              <div>
                <dt className="text-gray-500 dark:text-gray-400">{t("labs.turnaround", "Default turnaround (days)")}</dt>
                <dd className="font-medium text-gray-900 dark:text-white">{dash(viewLab.default_turnaround_days)}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-gray-500 dark:text-gray-400">{t("labs.address", "Address")}</dt>
                <dd className="font-medium text-gray-900 dark:text-white">{dash(viewLab.address)}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-gray-500 dark:text-gray-400">{t("labs.notes", "Notes")}</dt>
                <dd className="whitespace-pre-wrap font-medium text-gray-900 dark:text-white">{dash(viewLab.notes)}</dd>
              </div>
            </dl>
          </div>
        )}
      </Modal>

      <LabFormModal
        isOpen={!!editLab}
        lab={editLab}
        onClose={() => setEditLab(null)}
        onSuccess={() => {
          onChanged();
          fetchLabs();
        }}
      />

      <Modal isOpen={!!deactivateLab} onClose={() => setDeactivateLab(null)} className="max-w-md p-6">
        <h3 className="text-lg font-semibold text-gray-900 dark:text-white">{t("labs.deactivateTitle", "Deactivate this lab?")}</h3>
        <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
          {t("labs.deactivateBody", "New cases cannot be sent to this lab. Existing cases keep it, and you can reactivate it later.")}
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={() => setDeactivateLab(null)} className="px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-200">
            {t("common.cancel", "Cancel")}
          </button>
          <button
            type="button"
            disabled={isWorking}
            onClick={() => {
              if (deactivateLab) void runDeactivate(deactivateLab, false);
            }}
            className="px-4 py-2.5 text-sm font-medium text-white bg-gray-800 rounded-md hover:bg-gray-900 disabled:opacity-60 dark:bg-gray-200 dark:text-gray-900"
          >
            {t("labs.deactivate", "Deactivate")}
          </button>
        </div>
      </Modal>

      <Modal isOpen={!!deleteLab} onClose={() => setDeleteLab(null)} className="max-w-md p-6">
        <h3 className="text-lg font-semibold text-gray-900 dark:text-white">{t("labs.deleteTitle", "Delete this lab?")}</h3>
        <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
          {t("labs.deleteBody", "This removes the lab permanently. A lab that already has cases cannot be deleted; deactivate it instead.")}
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={() => setDeleteLab(null)} className="px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-200">
            {t("common.cancel", "Cancel")}
          </button>
          <button
            type="button"
            disabled={isWorking}
            onClick={() => {
              if (deleteLab) void runDelete(deleteLab);
            }}
            className="px-4 py-2.5 text-sm font-medium text-white bg-rose-600 rounded-md hover:bg-rose-700 disabled:opacity-60"
          >
            {t("common.delete", "Delete")}
          </button>
        </div>
      </Modal>
    </div>
  );
};
