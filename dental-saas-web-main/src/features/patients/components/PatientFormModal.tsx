"use client";

import React from "react";
import { Modal } from "@/components/ui/modal";
import { useLocale } from "@/hooks";
import { Patient } from "@/types";
import { PatientRegistrationForm } from "./PatientRegistrationForm";

interface PatientFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  patient?: Patient | null;
  onSuccess: (patient: Patient) => void;
}

export const PatientFormModal: React.FC<PatientFormModalProps> = ({
  isOpen,
  onClose,
  patient,
  onSuccess,
}) => {
  const { t } = useLocale();
  const isEdit = !!patient;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        isEdit
          ? t("patients.editTitle", "Edit Patient Record")
          : t("patients.createTitle", "Register New Patient")
      }
      className="max-w-2xl p-6"
    >
      <PatientRegistrationForm
        key={`${patient?.id ?? "new"}-${isOpen}`}
        patient={patient}
        variant="modal"
        showPageHeader={false}
        onCancel={onClose}
        onSuccess={(saved) => {
          onSuccess(saved);
          onClose();
        }}
      />
    </Modal>
  );
};
