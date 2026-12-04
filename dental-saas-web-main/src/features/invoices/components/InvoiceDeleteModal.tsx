"use client";

import React, { useState } from "react";
import { Modal } from "@/components/ui/modal";
import { FormErrorAlert } from "@/components/common/FormErrorAlert";
import ToothSpinner from "@/components/common/ToothSpinner";
import { useLocale, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import { InvoiceListItem } from "@/types";
import { DeletePlannedTreatmentsResult, invoicesApi } from "../api/invoicesApi";
import { translateApiFieldErrors } from "@/features/treatments/utils/translateApiFieldErrors";
import { AlertIcon } from "@/icons";

interface InvoiceDeleteModalProps {
  isOpen: boolean;
  onClose: () => void;
  invoice: InvoiceListItem | null;
  onSuccess: () => void;
}

type PlannedStep = "idle" | "confirm" | "result";

export const InvoiceDeleteModal: React.FC<InvoiceDeleteModalProps> = ({
  isOpen,
  onClose,
  invoice,
  onSuccess,
}) => {
  const { t, formatCurrency } = useLocale();
  const { toast } = useToast();
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [plannedStep, setPlannedStep] = useState<PlannedStep>("idle");
  const [plannedLabels, setPlannedLabels] = useState<string[]>([]);
  const [plannedResult, setPlannedResult] = useState<DeletePlannedTreatmentsResult | null>(null);

  if (!isOpen || !invoice) return null;

  const resetPlanned = () => {
    setPlannedStep("idle");
    setPlannedLabels([]);
    setPlannedResult(null);
    setError(null);
  };

  const finishClose = () => {
    resetPlanned();
    onClose();
  };

  const handleClose = () => {
    if (isDeleting) return;
    finishClose();
  };

  const handleDelete = async () => {
    setIsDeleting(true);
    setError(null);

    try {
      await invoicesApi.deleteInvoice(invoice.id);
      toast.success(t("invoices.deleteSuccess", "Invoice deleted successfully"));
      onSuccess();
      finishClose();
    } catch (err) {
      if (err instanceof ApiError) {
        const invoiceError = translateApiFieldErrors(err.errors, t)?.invoice?.[0];
        if (invoiceError) {
          setError(invoiceError);
        } else if (err.status === 422) {
          setError(t("invoices.deleteHasPayments", "Cannot cancel an invoice that has recorded payments."));
        } else {
          setError(err.message);
        }
      } else {
        setError(t("invoices.deleteError", "Failed to delete invoice. Please try again."));
      }
    } finally {
      setIsDeleting(false);
    }
  };

  const handlePreparePlanned = async () => {
    setIsDeleting(true);
    setError(null);

    try {
      const detail = await invoicesApi.getInvoice(invoice.id);
      const labels = Array.from(
        new Map(
          (detail.items ?? [])
            .filter((item): item is typeof item & { patient_treatment_id: string } =>
              Boolean(item.patient_treatment_id),
            )
            .map((item) => [
              item.patient_treatment_id,
              item.description || item.patient_treatment_id,
            ]),
        ).values(),
      );
      setPlannedLabels(labels);
      setPlannedStep("confirm");
    } catch {
      setError(t("invoices.deletePlannedLoadFailed", "Could not load the treatments on this invoice."));
    } finally {
      setIsDeleting(false);
    }
  };

  const handleDeletePlanned = async () => {
    setIsDeleting(true);
    setError(null);

    try {
      const result = await invoicesApi.deletePlannedTreatments(invoice.id);
      setPlannedResult(result);
      setPlannedStep("result");
      onSuccess();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError(t("invoices.deleteError", "Failed to delete invoice. Please try again."));
      }
    } finally {
      setIsDeleting(false);
    }
  };

  const refundDue = plannedResult?.refund_due != null ? Number(plannedResult.refund_due) : 0;

  return (
    <Modal isOpen={isOpen} onClose={handleClose} className="max-w-md p-6">
      <div className="flex items-center gap-3 text-rose-600 dark:text-rose-400 mb-3">
        <AlertIcon className="w-6 h-6 fill-current text-rose-500" />
        <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
          {plannedStep === "idle"
            ? t("invoices.deleteTitle", "Delete Invoice")
            : t("invoices.deletePlannedTreatments", "Delete planned treatments")}
        </h3>
      </div>

      {plannedStep === "idle" && (
        <p className="text-sm text-gray-600 dark:text-gray-300 mb-4">
          {t("invoices.deleteConfirm", "Are you sure you want to delete invoice #{invoice} for \"{patient}\"?")
            .replace("{patient}", invoice.patient_name || invoice.patient_id)
            .split("{invoice}")
            .flatMap((part, index) =>
              index === 0
                ? [part]
                : [
                    <bdi dir="ltr" key="invoice-id">
                      {invoice.id.slice(0, 8)}
                    </bdi>,
                    part,
                  ]
            )}
        </p>
      )}

      {plannedStep === "confirm" && (
        <div className="mb-4 space-y-2">
          <p className="text-sm text-gray-600 dark:text-gray-300">
            {t(
              "invoices.deletePlannedConfirm",
              "These planned treatments will be removed from the invoice. Treatments that cannot be deleted will be skipped.",
            )}
          </p>
          {plannedLabels.length === 0 ? (
            <p className="text-sm text-gray-500">
              {t("invoices.deletePlannedNone", "There are no planned treatments on this invoice.")}
            </p>
          ) : (
            <ul className="list-disc list-inside text-sm text-gray-700 dark:text-gray-200">
              {plannedLabels.map((label) => (
                <li key={label}>{label}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {plannedStep === "result" && plannedResult && (
        <div className="mb-4 space-y-2 text-sm text-gray-700 dark:text-gray-200">
          <p>
            {t("invoices.deletePlannedSuccess", "Removed {count} planned treatment(s).").replace(
              "{count}",
              String(plannedResult.deleted.length),
            )}
          </p>
          {plannedResult.skipped.length > 0 && (
            <div>
              <p className="font-medium">
                {t("invoices.deletePlannedSkipped", "Skipped treatments")}
              </p>
              <ul className="list-disc list-inside">
                {plannedResult.skipped.map((row) => (
                  <li key={row.patient_treatment_id}>
                    {translateApiFieldErrors({ treatment: [row.code] }, t)?.treatment?.[0] ?? row.code}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {refundDue > 0 && (
            <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
              {t(
                "invoices.refundDueMessage",
                "The patient paid more than this invoice now allows. Refund {{amount}} to the patient.",
              ).replace("{{amount}}", formatCurrency(refundDue))}
            </p>
          )}
        </div>
      )}

      <FormErrorAlert message={error} />

      <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-gray-100 dark:border-gray-800">
        <button
          type="button"
          onClick={plannedStep === "result" ? finishClose : plannedStep === "idle" ? handleClose : resetPlanned}
          disabled={isDeleting}
          className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700 transition-colors"
        >
          {plannedStep === "result"
            ? t("common.close", "Close")
            : t("common.cancel", "Cancel")}
        </button>
        {plannedStep === "idle" && (
          <>
            <button
              type="button"
              onClick={() => void handlePreparePlanned()}
              disabled={isDeleting}
              className="px-4 py-2 text-sm font-medium text-gray-800 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 dark:bg-gray-900 dark:text-gray-200 dark:border-gray-700 disabled:opacity-50"
            >
              {t("invoices.deletePlannedTreatments", "Delete planned treatments")}
            </button>
            <button
              type="button"
              onClick={() => void handleDelete()}
              disabled={isDeleting}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-rose-600 rounded-lg hover:bg-rose-700 disabled:opacity-50 transition-colors"
            >
              {isDeleting && <ToothSpinner size={16} color="#ffffff" />}
              <span>{t("common.delete", "Delete Invoice")}</span>
            </button>
          </>
        )}
        {plannedStep === "confirm" && plannedLabels.length > 0 && (
          <button
            type="button"
            onClick={() => void handleDeletePlanned()}
            disabled={isDeleting}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-rose-600 rounded-lg hover:bg-rose-700 disabled:opacity-50 transition-colors"
          >
            {isDeleting && <ToothSpinner size={16} color="#ffffff" />}
            <span>{t("invoices.deletePlannedTreatments", "Delete planned treatments")}</span>
          </button>
        )}
      </div>
    </Modal>
  );
};
