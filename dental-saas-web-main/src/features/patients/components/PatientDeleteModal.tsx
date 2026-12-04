"use client";

import React, { useState } from "react";
import { Modal } from "@/components/ui/modal";
import { FormErrorAlert } from "@/components/common/FormErrorAlert";
import ToothSpinner from "@/components/common/ToothSpinner";
import { useLocale, useToast } from "@/hooks";
import { ApiError, apiCache } from "@/lib/api";
import { Patient } from "@/types";
import { patientsApi } from "../api/patientsApi";
import { AlertIcon } from "@/icons";

interface PatientDeleteModalProps {
  isOpen: boolean;
  onClose: () => void;
  patient: Patient | null;
  onSuccess: () => void;
}

export const PatientDeleteModal: React.FC<PatientDeleteModalProps> = ({
  isOpen,
  onClose,
  patient,
  onSuccess,
}) => {
  const { t } = useLocale();
  const { toast } = useToast();
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen || !patient) return null;

  const handleDelete = async () => {
    setIsDeleting(true);
    setError(null);

    try {
      await patientsApi.deletePatient(patient.id);
      apiCache.invalidate("picker:patients");
      toast.success(t("patients.deleteSuccess", "Patient deleted successfully"));
      onSuccess();
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError(t("patients.deleteError", "Failed to delete patient. Please try again."));
      }
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} className="max-w-md p-6">
      <div className="flex items-center gap-3 text-rose-600 dark:text-rose-400 mb-3">
        <AlertIcon className="w-6 h-6 fill-current text-rose-500" />
        <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
          {t("patients.deleteTitle", "Delete Patient Record")}
        </h3>
      </div>

      <p className="text-sm text-gray-600 dark:text-gray-300 mb-4">
        {t("patients.deleteConfirm", "Are you sure you want to delete patient")} <strong>"{patient.full_name}"</strong>?
      </p>

      <FormErrorAlert message={error} />

      <div className="flex items-center justify-end gap-3 pt-4 border-t border-gray-100 dark:border-gray-800">
        <button
          type="button"
          onClick={onClose}
          disabled={isDeleting}
          className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700 transition-colors"
        >
          {t("common.cancel", "Cancel")}
        </button>
        <button
          type="button"
          onClick={handleDelete}
          disabled={isDeleting}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-rose-600 rounded-lg hover:bg-rose-700 disabled:opacity-50 transition-colors"
        >
          {isDeleting && <ToothSpinner size={16} color="#ffffff" />}
          <span>{t("common.delete", "Delete Patient")}</span>
        </button>
      </div>
    </Modal>
  );
};
