"use client";

import React, { useEffect, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { FormField } from "@/components/common/FormField";
import { FormErrorAlert } from "@/components/common/FormErrorAlert";
import ToothSpinner from "@/components/common/ToothSpinner";
import { useLocale, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import { Medicine } from "@/types";
import { MedicinePayload, medicinesApi } from "../api/medicinesApi";

interface MedicineFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  medicine?: Medicine | null;
  onSuccess: () => void;
}

const inputClass =
  "w-full px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:outline-hidden";

function blankToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export const MedicineFormModal: React.FC<MedicineFormModalProps> = ({
  isOpen,
  onClose,
  medicine,
  onSuccess,
}) => {
  const { t } = useLocale();
  const { toast } = useToast();

  const [name, setName] = useState("");
  const [defaultDose, setDefaultDose] = useState("");
  const [defaultFrequency, setDefaultFrequency] = useState("");
  const [defaultDuration, setDefaultDuration] = useState("");
  const [defaultInstructions, setDefaultInstructions] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  useEffect(() => {
    if (medicine) {
      setName(medicine.name || "");
      setDefaultDose(medicine.default_dose ?? "");
      setDefaultFrequency(medicine.default_frequency ?? "");
      setDefaultDuration(medicine.default_duration ?? "");
      setDefaultInstructions(medicine.default_instructions ?? "");
    } else {
      setName("");
      setDefaultDose("");
      setDefaultFrequency("");
      setDefaultDuration("");
      setDefaultInstructions("");
    }
    setGeneralError(null);
    setFieldErrors({});
  }, [medicine, isOpen]);

  const isEdit = !!medicine;

  const fieldLabels: Record<string, string> = {
    name: t("medicines.name", "Name"),
    default_dose: t("medicines.defaultDose", "Default dose"),
    default_frequency: t("medicines.defaultFrequency", "Default frequency"),
    default_duration: t("medicines.defaultDuration", "Default duration"),
    default_instructions: t("medicines.defaultInstructions", "Default instructions"),
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneralError(null);
    setFieldErrors({});

    if (!name.trim()) {
      setFieldErrors({
        name: [t("medicines.validation.nameRequired", "Name is required")],
      });
      return;
    }

    const payload: MedicinePayload = {
      name: name.trim(),
      default_dose: blankToNull(defaultDose),
      default_frequency: blankToNull(defaultFrequency),
      default_duration: blankToNull(defaultDuration),
      default_instructions: blankToNull(defaultInstructions),
    };

    setIsSubmitting(true);

    try {
      if (medicine) {
        await medicinesApi.updateMedicine(medicine.id, payload);
        toast.success(t("medicines.updateSuccess", "Medicine updated"));
      } else {
        const result = await medicinesApi.createMedicine(payload);
        if (result.status === 200) {
          toast.info(
            t("medicines.restoredOnCreate", "Medicine restored with the new defaults")
          );
        } else {
          toast.success(t("medicines.createSuccess", "Medicine added"));
        }
      }
      onSuccess();
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setGeneralError(err.message);
        if (err.errors) {
          setFieldErrors(err.errors);
        }
      } else {
        setGeneralError(t("common.unexpectedError", "An unexpected error occurred. Please try again."));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      busy={isSubmitting}
      title={isEdit ? t("medicines.editTitle", "Edit medicine") : t("medicines.createTitle", "Add medicine")}
      className="max-w-lg p-6"
    >
      <FormErrorAlert message={generalError} errors={fieldErrors} fieldLabels={fieldLabels} />

      <form onSubmit={handleSubmit} className="space-y-4">
        <FormField label={t("medicines.name", "Name")} required error={fieldErrors.name}>
          <input
            type="text"
            required
            maxLength={255}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("medicines.namePlaceholder", "e.g. Amoxicillin")}
            className={`${inputClass} h-10`}
          />
        </FormField>

        <FormField label={t("medicines.defaultDose", "Default dose")} error={fieldErrors.default_dose}>
          <input
            type="text"
            maxLength={255}
            value={defaultDose}
            onChange={(e) => setDefaultDose(e.target.value)}
            placeholder={t("medicines.defaultDosePlaceholder", "e.g. 500 mg")}
            className={`${inputClass} h-10`}
          />
        </FormField>

        <FormField
          label={t("medicines.defaultFrequency", "Default frequency")}
          error={fieldErrors.default_frequency}
        >
          <input
            type="text"
            maxLength={255}
            value={defaultFrequency}
            onChange={(e) => setDefaultFrequency(e.target.value)}
            placeholder={t("medicines.defaultFrequencyPlaceholder", "e.g. 3 times a day")}
            className={`${inputClass} h-10`}
          />
        </FormField>

        <FormField
          label={t("medicines.defaultDuration", "Default duration")}
          error={fieldErrors.default_duration}
        >
          <input
            type="text"
            maxLength={255}
            value={defaultDuration}
            onChange={(e) => setDefaultDuration(e.target.value)}
            placeholder={t("medicines.defaultDurationPlaceholder", "e.g. 5 days")}
            className={`${inputClass} h-10`}
          />
        </FormField>

        <FormField
          label={t("medicines.defaultInstructions", "Default instructions")}
          error={fieldErrors.default_instructions}
        >
          <textarea
            maxLength={5000}
            rows={4}
            value={defaultInstructions}
            onChange={(e) => setDefaultInstructions(e.target.value)}
            placeholder={t("medicines.defaultInstructionsPlaceholder", "e.g. After food")}
            className={inputClass}
          />
        </FormField>

        <div className="flex items-center justify-end gap-3 pt-4 border-t border-gray-100 dark:border-gray-800">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700 transition-colors"
          >
            {t("common.cancel", "Cancel")}
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-brand-500 rounded-lg hover:bg-brand-600 disabled:opacity-50 shadow-theme-xs transition-colors"
          >
            {isSubmitting && <ToothSpinner size={16} color="#ffffff" />}
            <span>
              {isEdit
                ? t("common.saveChanges", "Save Changes")
                : t("medicines.createButton", "Add medicine")}
            </span>
          </button>
        </div>
      </form>
    </Modal>
  );
};
