"use client";

import React, { useEffect, useState } from "react";
import { Modal } from "@/components/ui/modal";
import Badge from "@/components/ui/badge/Badge";
import ToothSpinner from "@/components/common/ToothSpinner";
import { ErrorState } from "@/components/common/ErrorState";
import { useEnumLabels, useLocale, usePermissions } from "@/hooks";
import { Patient } from "@/types";
import { patientsApi } from "../api/patientsApi";
import { patientBirthLabel } from "../utils/patientBirthLabel";
import { PencilIcon, DocsIcon, TaskIcon, UserIcon } from "@/icons";
import { MedicalHistoryDisplay } from "./MedicalHistoryDisplay";
import { PatientXrayScansSection } from "./PatientXrayScansSection";

interface PatientDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  patientId: string | null;
  onEdit?: (patient: Patient) => void;
}

export const PatientDetailModal: React.FC<PatientDetailModalProps> = ({
  isOpen,
  onClose,
  patientId,
  onEdit,
}) => {
  const { t, formatDate } = useLocale();
  const { getLabel } = useEnumLabels();
  const { canViewMedicalHistory } = usePermissions();

  const [patient, setPatient] = useState<Patient | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && patientId) {
      setIsLoading(true);
      setError(null);
      patientsApi
        .getPatient(patientId)
        .then((data) => setPatient(data))
        .catch((err) => setError(err.message || t("patients.loadError", "Failed to load patient details")))
        .finally(() => setIsLoading(false));
    } else {
      setPatient(null);
    }
  }, [isOpen, patientId]);

  if (!isOpen) return null;

  return (
    <Modal isOpen={isOpen} onClose={onClose} className="max-w-2xl p-6">
      <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-800 pb-4 mb-4">
        <h3 className="text-lg font-semibold text-gray-800 dark:text-white">
          {t("patients.detailTitle", "Patient Overview")}
        </h3>
      </div>

      {isLoading && (
        <div className="flex items-center justify-center py-12">
          <ToothSpinner size={32} />
        </div>
      )}

      {error && <ErrorState message={error} onRetry={() => patientId && patientsApi.getPatient(patientId)} />}

      {patient && !isLoading && (
        <div className="space-y-6">
          {/* Main Info Card */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-gray-50 dark:bg-gray-800/50 border border-gray-100 dark:border-gray-800">
            <div>
              <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-1">
                {patient.full_name}
              </h2>
              <p className="text-sm font-medium text-gray-600 dark:text-gray-400 flex items-center gap-1.5">
                <UserIcon className="w-5 h-5 fill-current text-gray-400" />
                <span>{patient.phone}</span>
              </p>
            </div>

            <div className="flex items-center gap-2">
              {patient.gender && (
                <Badge color={patient.gender === "male" ? "info" : "warning"}>
                  {getLabel("gender", patient.gender)}
                </Badge>
              )}
              {onEdit && (
                <button
                  onClick={() => {
                    onClose();
                    onEdit(patient);
                  }}
                  className="p-2 text-brand-600 bg-brand-50 rounded-lg hover:bg-brand-100 dark:bg-brand-950/40 dark:text-brand-400 transition-colors"
                  title={t("common.edit", "Edit")}
                  aria-label={t("common.edit", "Edit")}
                >
                  <PencilIcon className="w-5 h-5 fill-current" />
                </button>
              )}
            </div>
          </div>

          {/* Details Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-3.5 rounded-lg border border-gray-200 dark:border-gray-800">
              <span className="text-xs text-gray-500 dark:text-gray-400 block mb-0.5">
                {patient.date_of_birth ? t("patients.dateOfBirth", "Date of Birth") : t("patients.age", "Age")}
              </span>
              <span className="text-sm font-medium text-gray-800 dark:text-gray-200">
                {patientBirthLabel(patient, formatDate, (years) =>
                  t("patients.ageYearsValue", "{years} years").replace("{years}", String(years)),
                )}
              </span>
            </div>

            <div className="p-3.5 rounded-lg border border-gray-200 dark:border-gray-800 sm:col-span-2">
              <span className="text-xs text-gray-500 dark:text-gray-400 block mb-0.5">
                {t("patients.address", "Address")}
              </span>
              <span className="text-sm font-medium text-gray-800 dark:text-gray-200">
                {patient.address?.trim() ? patient.address : "—"}
              </span>
            </div>

            <div className="p-3.5 rounded-lg border border-gray-200 dark:border-gray-800">
              <span className="text-xs text-gray-500 dark:text-gray-400 block mb-0.5">
                {t("patients.registeredOn", "Registration Date")}
              </span>
              <span className="text-sm font-medium text-gray-800 dark:text-gray-200">
                {formatDate(patient.created_at)}
              </span>
            </div>
          </div>

          {/* Medical History Section */}
          <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800">
            <h4 className="text-sm font-semibold text-gray-900 dark:text-white mb-2 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <DocsIcon className="w-6 h-6 fill-current text-brand-500" />
                <span>{t("patients.medicalHistory", "Medical History")}</span>
              </span>
              {!canViewMedicalHistory && (
                <span className="text-xs text-amber-600 dark:text-amber-400 font-normal">
                  {t("patients.restrictedReceptionist", "(Restricted for Receptionist)")}
                </span>
              )}
            </h4>

            <MedicalHistoryDisplay
              medicalHistory={patient.medical_history}
              restricted={!canViewMedicalHistory}
            />
          </div>

          {canViewMedicalHistory && patientId && (
            <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800">
              <PatientXrayScansSection patientId={patientId} />
            </div>
          )}

          {/* Notes Section */}
          {patient.notes && (
            <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800">
              <h4 className="text-sm font-semibold text-gray-900 dark:text-white mb-1 flex items-center gap-1.5">
                <TaskIcon className="w-6 h-6 fill-current text-brand-500" />
                <span>{t("patients.notes", "General Notes")}</span>
              </h4>
              <p className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-line">
                {patient.notes}
              </p>
            </div>
          )}
        </div>
      )}

      <div className="flex justify-end pt-4 border-t border-gray-100 dark:border-gray-800 mt-6">
        <button
          onClick={onClose}
          className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700 transition-colors"
        >
          {t("common.close", "Close")}
        </button>
      </div>
    </Modal>
  );
};
