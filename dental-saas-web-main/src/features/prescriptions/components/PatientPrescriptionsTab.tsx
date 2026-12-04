"use client";

import React, { useCallback, useEffect, useState } from "react";
import { DataTable, Column } from "@/components/common/DataTable";
import { ErrorState } from "@/components/common/ErrorState";
import { useAuth, useCan, useLocale, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import { PaginationMeta, Prescription } from "@/types";
import { PlusIcon } from "@/icons";
import { prescriptionsApi } from "../api/prescriptionsApi";
import { PrescriptionFormModal } from "./PrescriptionFormModal";
import { PrescriptionViewModal } from "./PrescriptionViewModal";
import { canMutatePrescription } from "../utils/prescriptionAccess";
import { notesPreview } from "../utils/prescriptionItems";
import { useConfirm } from "@/components/ui/confirm-dialog";

interface PatientPrescriptionsTabProps {
  patientId: string;
  patientName?: string;
  appointmentId?: string | null;
}

export const PatientPrescriptionsTab: React.FC<PatientPrescriptionsTabProps> = ({
  patientId,
  patientName = "",
  appointmentId,
}) => {
  const { t, formatDate, formatNumber } = useLocale();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const { toast } = useToast();
  const { user } = useAuth();
  const canWrite = useCan("prescription:write");

  const [items, setItems] = useState<Prescription[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(15);
  const [isLoading, setIsLoading] = useState(true);
  const [errorState, setErrorState] = useState<{ message: string; statusCode?: number } | null>(null);

  const [formPrescription, setFormPrescription] = useState<Prescription | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [sheet, setSheet] = useState<{ prescription: Prescription; autoUpload: boolean } | null>(null);
  const [uploadSession, setUploadSession] = useState(0);

  const fetchItems = useCallback(async () => {
    setIsLoading(true);
    setErrorState(null);
    try {
      const result = await prescriptionsApi.getPatientPrescriptions(patientId, {
        page,
        per_page: perPage,
      });
      setItems(result.items);
      setMeta(result.meta);
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setErrorState({ message: err.message, statusCode: err.status });
      } else {
        setErrorState({ message: t("prescriptions.loadError", "Could not load prescriptions.") });
      }
    } finally {
      setIsLoading(false);
    }
  }, [patientId, page, perPage, t]);

  useEffect(() => {
    void fetchItems();
  }, [fetchItems]);

  const forbiddenMessage = t("prescriptions.forbidden", "You can only change prescriptions you wrote.");

  const handleDelete = async (prescription: Prescription) => {
    const ok = await confirm({
      title: t("prescriptions.deleteConfirm", "Delete this prescription?"),
      confirmLabel: t("common.delete", "Delete"),
    });
    if (!ok) return;
    try {
      await prescriptionsApi.deletePrescription(prescription.id);
      toast.success(t("prescriptions.deleteSuccess", "Prescription deleted"));
      if (sheet?.prescription.id === prescription.id) setSheet(null);
      fetchItems();
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        toast.error(forbiddenMessage);
      } else if (err instanceof ApiError) {
        toast.error(err.message);
      } else {
        toast.error(t("prescriptions.deleteError", "Could not delete the prescription."));
      }
    }
  };

  const columns: Column<Prescription>[] = [
    {
      header: t("prescriptions.date", "Date"),
      cell: (item) => (
        <span className="text-sm text-gray-700 dark:text-gray-300">
          {item.created_at ? formatDate(item.created_at) : "—"}
        </span>
      ),
    },
    {
      header: t("prescriptions.doctor", "Doctor"),
      cell: (item) => <span className="font-medium text-gray-900 dark:text-white">{item.doctor_name}</span>,
    },
    {
      header: t("prescriptions.itemCount", "Items"),
      cell: (item) => <span className="font-mono">{formatNumber(item.items?.length ?? 0)}</span>,
    },
    {
      header: t("prescriptions.notes", "Notes"),
      cell: (item) => {
        const preview = notesPreview(item.notes);
        return preview ? (
          <span dir="auto" className="line-clamp-2 text-sm text-gray-600 dark:text-gray-300">
            {preview}
          </span>
        ) : (
          <span className="text-gray-400">—</span>
        );
      },
    },
    {
      header: t("common.actions", "Actions"),
      className: "text-end",
      cell: (item) => {
        const canChange = canMutatePrescription({
          canWrite,
          role: user?.role,
          userId: user?.id,
          doctorId: item.doctor_id,
        });
        return (
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setSheet({ prescription: item, autoUpload: false })}
              className="text-sm font-medium text-gray-700 hover:text-brand-600 dark:text-gray-200"
            >
              {t("prescriptions.view", "View")}
            </button>
            {canChange && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setFormPrescription(item);
                    setIsFormOpen(true);
                  }}
                  className="text-sm font-medium text-brand-600 hover:text-brand-700 dark:text-brand-400 dark:hover:text-brand-300"
                >
                  {t("prescriptions.edit", "Edit")}
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(item)}
                  className="text-sm font-medium text-rose-600 hover:text-rose-700"
                >
                  {t("prescriptions.delete", "Delete")}
                </button>
              </>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-4">
      {confirmDialog}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {t("prescriptions.subtitle", "Medicines prescribed for this patient.")}
        </p>
        {canWrite && (
          <button
            type="button"
            onClick={() => {
              setFormPrescription(null);
              setIsFormOpen(true);
            }}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-brand-500 rounded-md hover:bg-brand-600"
          >
            <PlusIcon className="w-3 h-3 fill-current" />
            <span>{t("prescriptions.newButton", "New prescription")}</span>
          </button>
        )}
      </div>

      {errorState ? (
        <ErrorState message={errorState.message} statusCode={errorState.statusCode} onRetry={fetchItems} />
      ) : (
        <DataTable
          columns={columns}
          data={items}
          meta={meta}
          isLoading={isLoading}
          onPageChange={setPage}
          onPerPageChange={(num) => {
            setPerPage(num);
            setPage(1);
          }}
          emptyTitle={t("prescriptions.emptyTitle", "No prescriptions yet")}
          emptyDescription={t("prescriptions.emptyDescription", "Write a prescription for this patient.")}
          emptyActionLabel={canWrite ? t("prescriptions.newButton", "New prescription") : undefined}
          onEmptyAction={
            canWrite
              ? () => {
                  setFormPrescription(null);
                  setIsFormOpen(true);
                }
              : undefined
          }
        />
      )}

      <PrescriptionFormModal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        patientId={patientId}
        appointmentId={appointmentId}
        prescription={formPrescription}
        onSuccess={(saved) => {
          void fetchItems();
          setUploadSession((session) => session + 1);
          setSheet({ prescription: saved, autoUpload: true });
        }}
      />
      <PrescriptionViewModal
        prescription={sheet?.prescription ?? null}
        patientName={patientName}
        autoUpload={sheet?.autoUpload ?? false}
        uploadSession={uploadSession}
        canUpload={
          sheet
            ? canMutatePrescription({
                canWrite,
                role: user?.role,
                userId: user?.id,
                doctorId: sheet.prescription.doctor_id,
              })
            : false
        }
        onClose={() => setSheet(null)}
        onUploaded={(updated) => {
          setSheet((prev) =>
            prev && prev.prescription.id === updated.id ? { ...prev, prescription: updated } : prev
          );
          void fetchItems();
        }}
      />
    </div>
  );
};
